(function () {
  "use strict";

  const CHART_COLORS = [
    "#2563eb",
    "#10b981",
    "#f59e0b",
    "#8b5cf6",
    "#ec4899",
    "#06b6d4",
  ];

  const DISTRICTS = ["工业园区", "吴中区", "姑苏区", "吴江区", "相城区"];

  const STATE = {
    core: null,
    tab: "explore",
    compSubTab: "layouts",   // 'layouts' | 'review' | 'deals' | 'gallery'
    matrixSubTab: "sectors", // 'sectors' | 'budget' | 'peers'
    district: "全部",
    sector: "全部",
    budget: "all",
    query: "",
    selectedCompId: "",
    selectedLayoutId: "all",
    chartMetric: "total",    // 'total' | 'unit' (per user request: default total-price trend, switchable to unit price)
    showAllCompDeals: false,
    dealsCache: {},
    dealsLoadingId: "",
    allDealsCache: null,
    allDealsLoading: false,
    dealsPage: 1,
    dealsFilterOpen: false,
    dealsFilter: { district: "全部", sector: "全部", compound: "全部", year: "全部", areaBucket: "all", q: "", sortBy: "date_desc" },
    matrixDistrict: "全部",
    matrixBudget: "200-500",
    nbDistrict: "全部",
    peerQuery: "",
    favorites: [],
    lbList: [],
    lbIdx: 0,
    lbZoomed: false,
    deferredPrompt: null,
    swWaiting: null,
  };

  function loadPrefs() {
    try {
      const savedTheme = localStorage.getItem("sz5_pwa_theme") || localStorage.getItem("sip_pwa_theme");
      if (savedTheme === "dark" || savedTheme === "light") {
        document.body.setAttribute("data-theme", savedTheme);
        const btn = document.getElementById("theme-btn");
        if (btn) btn.textContent = savedTheme === "dark" ? "☀️" : "🌙";
      }
      const favRaw = localStorage.getItem("sz5_pwa_favs") || localStorage.getItem("sip_pwa_favs");
      if (favRaw) {
        const arr = JSON.parse(favRaw);
        if (Array.isArray(arr)) STATE.favorites = arr;
      }
    } catch (_) {}
  }

  function saveFavs() {
    try { localStorage.setItem("sz5_pwa_favs", JSON.stringify(STATE.favorites)); } catch (_) {}
  }

  window.toggleTheme = function () {
    const cur = document.body.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = cur === "dark" ? "light" : "dark";
    document.body.setAttribute("data-theme", next);
    const btn = document.getElementById("theme-btn");
    if (btn) btn.textContent = next === "dark" ? "☀️" : "🌙";
    try { localStorage.setItem("sz5_pwa_theme", next); } catch (_) {}
  };

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(s) {
    return esc(s).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  function parseDateMs(str) {
    const p = String(str || "2026-01-15").split("-").map(Number);
    return Date.UTC(p[0] || 2026, (p[1] || 1) - 1, p[2] || 15);
  }

  function resolveAsset(relPath) {
    if (!relPath) return "";
    return relPath.startsWith("./") ? relPath : "./" + relPath.replace(/^\/+/, "");
  }

  function shortLayoutLabel(l) {
    const name = String(l.name || "").trim();
    const m = name.match(/\d+(?:[–\-~.]\d+)*(?:㎡|平)/);
    if (m) {
      let tag = m[0];
      if (name.includes("洋房") && tag.length <= 7) tag += "洋房";
      else if (name.includes("高层") && tag.length <= 7) tag += "高层";
      else if (name.includes("小高") && tag.length <= 7) tag += "小高";
      else if (name.includes("联排") && tag.length <= 7) tag += "联排";
      else if (name.includes("叠") && tag.length <= 7) tag += "叠墅";
      else if (name.includes("顶复") && tag.length <= 7) tag += "顶复";
      else if (name.includes("底复") && tag.length <= 7) tag += "底复";
      else if (name.includes("公寓") && tag.length <= 7) tag += "公寓";
      return tag;
    }
    return name.length > 10 ? name.slice(0, 10) + "…" : name;
  }

  function checkOverflow() {
    requestAnimationFrame(() => {
      const vw = window.innerWidth;
      let ov = document.documentElement.scrollWidth > vw + 1;
      if (!ov) {
        const nodes = document.querySelectorAll("header, main, nav, .card, .chart-wrap, .hairline-row");
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") continue;
          const r = el.getBoundingClientRect();
          if (r.right > vw + 2 || r.left < -2) { ov = true; break; }
        }
      }
      document.body.setAttribute("data-overflow", ov ? "1" : "0");
      document.body.setAttribute("data-vw", String(vw));
    });
  }

  function matchBudget(totalMin, totalMax, b) {
    if (b === "all") return true;
    if (totalMin == null || totalMax == null) return false;
    if (b === "u200") return totalMin <= 200;
    if (b === "200-500") return totalMax >= 200 && totalMin <= 500;
    if (b === "200-350") return totalMax >= 200 && totalMin <= 350;
    if (b === "350-500") return totalMax >= 350 && totalMin <= 500;
    if (b === "500-800") return totalMax >= 500 && totalMin <= 800;
    if (b === "800p") return totalMax >= 800;
    return true;
  }

  function getFilteredCompounds() {
    const comps = STATE.core ? STATE.core.compounds : [];
    const q = STATE.query.trim().toLowerCase();
    return comps.filter((c) => {
      if (STATE.district === "★ 收藏") {
        if (!STATE.favorites.includes(c.id)) return false;
      } else if (STATE.district !== "全部" && c.district !== STATE.district) {
        return false;
      }
      if (STATE.sector !== "全部" && c.sector !== STATE.sector) {
        return false;
      }
      const st = c.stats || {};
      if (!matchBudget(st.total_min, st.total_max, STATE.budget)) return false;
      if (!q) return true;
      const blob = [
        c.name, c.district, c.sector, c.subdistrict, c.school, c.tag, c.summary, c.dual_bath_status || "",
        ...(c.layouts || []).map((l) => l.name + " " + l.rooms + " " + l.area_range),
      ].join(" ").toLowerCase();
      return blob.includes(q);
    });
  }

  function renderHeaderMeta() {
    const m = STATE.core.meta;
    const cutoff = (m.date_range || "").split("至").pop().trim();
    const lbl = document.getElementById("cutoff-label");
    if (lbl) lbl.textContent = `纯成交价 · ${m.total_deals}套 · 5大区(${m.total_compounds_covered}盘) · 截至${cutoff.slice(2)}`;
    const gm = document.getElementById("picker-global-meta");
    if (gm) gm.textContent = `5区全库 ${m.total_deals} 套 · ${m.core_compounds_count} 主力盘`;
  }

  function renderDistrictPills() {
    const el = document.getElementById("district-pills");
    if (!el) return;
    const dc = STATE.core.meta.district_core_counts || {};
    const items = ["全部", "★ 收藏", ...DISTRICTS];
    el.innerHTML = items.map((d) => {
      const cnt = d === "全部" ? STATE.core.meta.core_compounds_count
        : d === "★ 收藏" ? STATE.favorites.length
        : (dc[d] || 0);
      const label = d === "全部" ? `全部5区(${cnt})` : `${d}(${cnt})`;
      return `<button class="pill-btn ${STATE.district === d ? "active" : ""}" type="button" onclick="setDistrict('${esc(d)}')">${esc(label)}</button>`;
    }).join("");
  }

  function renderSectorPills() {
    const comps = STATE.core.compounds;
    const scoped = (STATE.district === "全部" || STATE.district === "★ 收藏")
      ? comps
      : comps.filter((c) => c.district === STATE.district);
    const secs = ["全部", ...Array.from(new Set(scoped.map((c) => c.sector)))];
    if (!secs.includes(STATE.sector)) STATE.sector = "全部";
    document.getElementById("sector-pills").innerHTML = secs.map((s) => `
      <button class="pill-btn ${STATE.sector === s ? "active" : ""}" type="button" onclick="setSector('${esc(s)}')">${esc(s)}</button>
    `).join("");
  }

  window.setDistrict = function (d) {
    STATE.district = d;
    STATE.sector = "全部";
    onFilterChange();
  };

  window.setSector = function (s) {
    STATE.sector = s;
    onFilterChange();
  };

  window.onFilterChange = function () {
    const sEl = document.getElementById("comp-search");
    const bEl = document.getElementById("budget-filter");
    STATE.query = sEl ? sEl.value : "";
    STATE.budget = bEl ? bEl.value : "all";
    renderDistrictPills();
    renderSectorPills();
    const list = getFilteredCompounds();
    if (list.length && !list.some((c) => c.id === STATE.selectedCompId)) {
      STATE.selectedCompId = list[0].id;
      STATE.selectedLayoutId = "all";
      STATE.showAllCompDeals = false;
    }
    renderExplore();
  };

  window.selectCompound = function (cid, closeDrawer) {
    STATE.selectedCompId = cid;
    STATE.selectedLayoutId = "all";
    STATE.showAllCompDeals = false;
    if (closeDrawer) closePickerSheet();
    renderExplore();
    ensureCompoundDeals(cid);
  };

  window.selectLayout = function (lid) {
    STATE.selectedLayoutId = STATE.selectedLayoutId === lid ? "all" : lid;
    renderCompoundDetail();
  };

  window.resetLayout = function () {
    STATE.selectedLayoutId = "all";
    renderCompoundDetail();
  };

  window.setCompSubTab = function (st) {
    STATE.compSubTab = st;
    renderCompoundDetail();
  };

  window.setChartMetric = function (m) {
    STATE.chartMetric = m;
    renderCompoundDetail();
  };

  window.stepCompound = function (delta) {
    const list = getFilteredCompounds();
    if (!list.length) return;
    const idx = list.findIndex((c) => c.id === STATE.selectedCompId);
    const next = (idx + delta + list.length) % list.length;
    selectCompound(list[next].id, false);
  };

  window.toggleFavCurrent = function () {
    const cid = STATE.selectedCompId;
    if (!cid) return;
    const idx = STATE.favorites.indexOf(cid);
    if (idx >= 0) STATE.favorites.splice(idx, 1);
    else STATE.favorites.push(cid);
    saveFavs();
    renderDistrictPills();
    renderExplore();
  };

  window.openPickerSheet = function () {
    document.getElementById("picker-backdrop").classList.add("open");
  };

  window.closePickerSheet = function () {
    document.getElementById("picker-backdrop").classList.remove("open");
  };

  async function ensureCompoundDeals(cid) {
    if (!cid || STATE.dealsCache[cid] || STATE.dealsLoadingId === cid) return;
    STATE.dealsLoadingId = cid;
    try {
      const resp = await fetch(`./data/deals/${encodeURIComponent(cid)}.json`);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      STATE.dealsCache[cid] = Array.isArray(data.deals) ? data.deals : [];
    } catch (err) {
      window.__recordPwaError("Load compound deals failed (" + cid + "): " + err);
    } finally {
      if (STATE.dealsLoadingId === cid) STATE.dealsLoadingId = "";
      if (STATE.tab === "explore" && STATE.selectedCompId === cid) {
        renderCompoundDetail();
      }
    }
  }

  async function ensureAllDeals() {
    if (STATE.allDealsCache || STATE.allDealsLoading) return;
    STATE.allDealsLoading = true;
    try {
      const resp = await fetch("./data/deals_all.json");
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const arr = await resp.json();
      STATE.allDealsCache = Array.isArray(arr) ? arr : [];
    } catch (err) {
      window.__recordPwaError("Load deals_all.json failed: " + err);
    } finally {
      STATE.allDealsLoading = false;
      if (STATE.tab === "deals") renderDealsTab();
    }
  }

  function renderExplore() {
    const list = getFilteredCompounds();
    const sheetSub = document.getElementById("picker-sub-count");
    if (sheetSub) {
      sheetSub.textContent = `5区全库 ${STATE.core.meta.total_deals} 套实盘 · 匹配 ${list.length}/${STATE.core.meta.core_compounds_count} 主力盘`;
    }

    const dirEl = document.getElementById("comp-dir");
    if (!list.length) {
      dirEl.innerHTML = `<div class="muted-text text-xs" style="padding:12px;">当前筛选无匹配小区，请切换大区或放宽预算条件。</div>`;
      document.getElementById("comp-detail").innerHTML = `<div class="card text-sm muted-text">暂无匹配小区，请调整大区/板块/总价筛选。</div>`;
      checkOverflow();
      return;
    }

    dirEl.innerHTML = list.map((c) => {
      const st = c.stats || {};
      const active = c.id === STATE.selectedCompId ? "active" : "";
      const isFav = STATE.favorites.includes(c.id);
      return `
        <div class="dir-item ${active}" onclick="selectCompound('${esc(c.id)}', true)">
          <div class="row-top">
            <span class="fw-600 text-sm">${isFav ? "★ " : ""}${esc(c.name)}</span>
            <span class="text-xs unit-accent tnum">${st.unit_med ?? "—"}w/㎡</span>
          </div>
          <div class="row-top text-xs muted-text">
            <span>${esc(c.district)}·${esc(c.sector)} · ${c.layouts.length}档</span>
            <span class="tnum">${st.count || 0}套 · ${st.total_min ?? "—"}–${st.total_max ?? "—"}万</span>
          </div>
        </div>
      `;
    }).join("");

    const curComp = STATE.core.compounds.find((c) => c.id === STATE.selectedCompId) || list[0];
    if (curComp) {
      STATE.selectedCompId = curComp.id;
      ensureCompoundDeals(curComp.id);
    }

    renderCompoundDetail();
  }

  window.showChartPoint = function (text) {
    const el = document.getElementById("chart-readout");
    if (el) el.innerHTML = `<span><strong style="color:var(--primary);">● </strong>${esc(text)}</span>`;
  };

  function buildTrendChartSVG(comp, compDeals) {
    const metric = STATE.chartMetric;
    const selLid = STATE.selectedLayoutId;
    const isSingle = selLid !== "all";
    const targetLayouts = isSingle ? comp.layouts.filter((l) => l.id === selLid) : comp.layouts;

    const allPoints = [];
    const seriesList = [];

    targetLayouts.forEach((l, i) => {
      const realIdx = comp.layouts.findIndex((x) => x.id === l.id);
      const color = CHART_COLORS[(realIdx >= 0 ? realIdx : i) % CHART_COLORS.length];
      const lDeals = compDeals.filter((d) => d.layout_id === l.id);

      lDeals.forEach((d) => {
        allPoints.push({ d, color, layoutName: l.name, val: metric === "unit" ? d.unit : d.total });
      });

      const byYm = {};
      lDeals.forEach((d) => {
        (byYm[d.ym] = byYm[d.ym] || []).push(metric === "unit" ? d.unit : d.total);
      });
      let pts = Object.keys(byYm).sort().map((ym) => {
        const vals = byYm[ym].slice().sort((a, b) => a - b);
        const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
        return { ym, ms: parseDateMs(ym + "-15"), val: Number(mid.toFixed(2)), n: vals.length };
      });

      if (!pts.length && STATE.dealsLoadingId === comp.id && metric === "unit" && l.stats?.monthly?.length) {
        pts = l.stats.monthly.map((m) => ({
          ym: m.ym,
          ms: parseDateMs(m.ym + "-15"),
          val: m.med,
          n: m.n,
        }));
        pts.forEach((pt) => allPoints.push({ d: { date: pt.ym + "-15", area: "—", total: "—", unit: pt.val, floor: "月均", source: "" }, color, layoutName: l.name, val: pt.val }));
      }

      if (pts.length) seriesList.push({ layout: l, color, pts });
    });

    if (!allPoints.length) {
      if (STATE.dealsLoadingId === comp.id) {
        return `<div class="chart-readout"><span>正在加载实盘走势数据...</span></div>`;
      }
      return `<div class="chart-readout"><span>该户型暂无带日期的实盘样本，可切换下方「图库」或「口碑避坑」查看详情。</span></div>`;
    }

    const isMobile = window.innerWidth < 640;
    const W = isMobile ? 380 : 760;
    const H = isMobile ? 212 : 276;
    const padL = isMobile ? 42 : 52;
    const padR = isMobile ? 10 : 18;
    const padT = isMobile ? 25 : 26;
    const padB = isMobile ? 26 : 32;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const fontSz = 12;

    let minX = Math.min(...allPoints.map((p) => parseDateMs(p.d.date)));
    let maxX = Math.max(...allPoints.map((p) => parseDateMs(p.d.date)));
    seriesList.forEach((s) => s.pts.forEach((pt) => {
      if (pt.ms < minX) minX = pt.ms;
      if (pt.ms > maxX) maxX = pt.ms;
    }));
    if (maxX - minX < 30 * 86400000) {
      minX -= 20 * 86400000;
      maxX += 20 * 86400000;
    } else {
      const span = maxX - minX;
      minX -= span * 0.04;
      maxX += span * 0.04;
    }

    let minY = Math.min(...allPoints.map((p) => p.val));
    let maxY = Math.max(...allPoints.map((p) => p.val));
    if (maxY - minY < (metric === "unit" ? 0.5 : 30)) {
      const padV = metric === "unit" ? 0.4 : 25;
      minY = Math.max(0, minY - padV);
      maxY = maxY + padV;
    } else {
      const sp = maxY - minY;
      minY = Math.max(0, minY - sp * 0.14);
      maxY = maxY + sp * 0.12;
    }

    const mapX = (ms) => padL + ((ms - minX) / (maxX - minX)) * plotW;
    const mapY = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

    let yGrid = "";
    for (let g = 0; g <= 3; g++) {
      const v = minY + ((maxY - minY) * g) / 3;
      const y = mapY(v);
      const lbl = metric === "unit" ? v.toFixed(2) : Math.round(v);
      yGrid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--hairline)" stroke-dasharray="3,3" stroke-width="1"/>`;
      yGrid += `<text x="${padL - 5}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="${fontSz}" fill="var(--muted)">${lbl}</text>`;
    }

    const dMin = new Date(minX);
    const months = [];
    let cy = dMin.getUTCFullYear(), cm = dMin.getUTCMonth();
    while (Date.UTC(cy, cm, 1) <= maxX + 15 * 86400000) {
      months.push(Date.UTC(cy, cm, 15));
      cm += 1;
      if (cm >= 12) { cm = 0; cy += 1; }
    }
    const maxLabels = isMobile ? 5 : 8;
    const stepM = Math.max(1, Math.ceil(months.length / maxLabels));
    let xTicks = "";
    months.forEach((ms, idx) => {
      if (ms < minX || ms > maxX) return;
      if (idx % stepM !== 0 && idx !== months.length - 1) return;
      const dt = new Date(ms);
      const lbl = `${String(dt.getUTCFullYear()).slice(2)}/${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
      const x = mapX(ms);
      xTicks += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="var(--hairline)" stroke-opacity="0.5" stroke-width="1"/>`;
      xTicks += `<text x="${x.toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="${fontSz}" fill="var(--muted)">${lbl}</text>`;
    });

    const linesSvg = seriesList.map((s) => {
      if (s.pts.length < 2) return "";
      const dPath = s.pts.map((pt, idx) => `${idx === 0 ? "M" : "L"}${mapX(pt.ms).toFixed(1)},${mapY(pt.val).toFixed(1)}`).join(" ");
      return `<path d="${dPath}" fill="none" stroke="${s.color}" stroke-width="${isSingle ? 2.5 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }).join("");

    const medianDotsSvg = seriesList.map((s) =>
      s.pts.map((pt) => {
        const cx = mapX(pt.ms).toFixed(1), cy = mapY(pt.val).toFixed(1);
        const tip = `${shortLayoutLabel(s.layout)} · ${pt.ym}中位 ${pt.val}${metric === "unit" ? "w/㎡" : "万"} (${pt.n}套)`;
        const safeTip = esc(tip).replace(/'/g, "&#39;");
        return `<circle cx="${cx}" cy="${cy}" r="${isSingle ? 4.4 : 3.5}" fill="${s.color}" stroke="var(--card)" stroke-width="1.4"
          onclick="showChartPoint('${safeTip}')" onmousemove="showChartPoint('${safeTip}')" style="cursor:pointer;"/>`;
      }).join("")
    ).join("");

    const scatterSvg = allPoints.map((p) => {
      const cx = mapX(parseDateMs(p.d.date)).toFixed(1);
      const cy = mapY(p.val).toFixed(1);
      const tip = `${p.d.date} · ${p.d.area}㎡ · ${p.d.total}万 (${p.d.unit}w/㎡)${p.d.floor ? " · " + p.d.floor : ""}`;
      const safeTip = esc(tip).replace(/'/g, "&#39;");
      const r = isSingle ? 4.4 : 3.2;
      const op = isSingle ? "0.84" : "0.42";
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${p.color}" style="opacity:${op};cursor:pointer;"
        onclick="showChartPoint('${safeTip}')" onmousemove="showChartPoint('${safeTip}')"/>`;
    }).join("");

    const latestPoint = allPoints.slice().sort((a, b) => String(b.d.date).localeCompare(String(a.d.date)))[0];
    const defaultReadout = latestPoint && latestPoint.d.total !== "—"
      ? `最新成交 ${latestPoint.d.date} · ${latestPoint.d.area}㎡ · ${latestPoint.d.total}万 (${latestPoint.d.unit}w/㎡) · 点击圆点可切换`
      : "点击图中任意圆点查看该笔真实成交详情";

    const yUnitLabel = metric === "unit" ? "万/㎡" : "总价(万)";

    return `
      <div class="chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="${esc(comp.name)}成交走势图">
          <text x="4" y="12" font-size="11" fill="var(--muted)">${yUnitLabel}</text>
          ${yGrid}
          ${xTicks}
          <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border)" stroke-width="1"/>
          ${scatterSvg}
          ${linesSvg}
          ${medianDotsSvg}
        </svg>
      </div>
      <div class="chart-readout tnum" id="chart-readout">
        <span><strong style="color:var(--primary);">● </strong>${esc(defaultReadout)}</span>
      </div>
    `;
  }

  function renderSubTabContent(comp, compDeals, imgs) {
    const sub = STATE.compSubTab;
    const selLid = STATE.selectedLayoutId;
    const selLayout = selLid === "all" ? null : comp.layouts.find((l) => l.id === selLid);
    const shownDeals = selLayout ? compDeals.filter((d) => d.layout_id === selLayout.id) : compDeals;
    const layoutNameMap = {};
    comp.layouts.forEach((l) => { layoutNameMap[l.id] = shortLayoutLabel(l); });

    if (sub === "layouts") {
      return `
        <div class="list-stack">
          ${comp.layouts.map((l, i) => {
            const lst = l.stats || {};
            const col = CHART_COLORS[i % CHART_COLORS.length];
            const isActive = l.id === selLid;
            return `
              <div class="hairline-row layout-row ${isActive ? "active" : ""}" onclick="selectLayout('${esc(l.id)}')">
                <div class="row-top">
                  <div class="row-left">
                    <span class="dot-swatch" style="background:${col};"></span>
                    <span class="row-title">${esc(l.name)}</span>
                  </div>
                  <span class="row-price unit-accent tnum">${lst.count ? lst.total_med + "万" : "—"} <span class="muted-text text-xs">(${lst.count ? lst.unit_med + "w/㎡" : "—"})</span></span>
                </div>
                <div class="row-top text-xs muted-text tnum">
                  <span>${esc(l.rooms)} · ${esc(l.area_range)}</span>
                  <span>${lst.count || 0}套 · ${lst.count ? `${lst.total_min}–${lst.total_max}万` : "暂无"}</span>
                </div>
                <div class="inline-note"><span class="dot-swatch dot-pro"></span><span>${fmt(l.pros)}</span></div>
                <div class="inline-note"><span class="dot-swatch dot-con"></span><span>${fmt(l.cons)}</span></div>
                ${isActive && l.img ? `
                  <div class="layout-floorplan-preview" onclick="event.stopPropagation();openLightboxByFile('${esc(l.img)}')">
                    <img src="${resolveAsset(l.img)}" alt="${esc(l.name)}" loading="lazy" />
                    <div class="text-xs">
                      <div class="fw-600">查看该户型原图</div>
                      <div class="muted-text">点击放大并可左右浏览同盘实拍</div>
                    </div>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      `;
    }

    if (sub === "review") {
      const rd = comp.review_detail;
      return `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <p class="text-sm" style="margin:0;">${fmt(comp.summary)}</p>
          ${rd ? `
            <div class="review-grid-4">
              <div class="review-block text-xs"><div class="fw-600" style="color:var(--primary);margin-bottom:3px;">小区环境与物业</div>${fmt(rd.environment)}</div>
              <div class="review-block text-xs"><div class="fw-600" style="color:var(--primary);margin-bottom:3px;">商业交通配套</div>${fmt(rd.amenities)}</div>
              <div class="review-block text-xs"><div class="fw-600" style="color:var(--primary);margin-bottom:3px;">对应学区</div>${fmt(rd.school)}</div>
              <div class="review-block text-xs"><div class="fw-600" style="color:var(--primary);margin-bottom:3px;">隔音与业主真实评价</div>${fmt(rd.sound_owner)}</div>
            </div>
            ${rd.pitfalls ? `<div class="review-block review-cons text-xs"><div class="fw-600" style="color:var(--warning);margin-bottom:3px;">实操避坑提醒</div>${fmt(rd.pitfalls)}</div>` : ""}
          ` : ""}
          <div class="two-col-desktop" style="display:grid;gap:10px;">
            <div class="review-block review-pros">
              <div class="fw-600 text-sm" style="color:var(--success);">小区核心优势</div>
              <ul class="clean-list">${(comp.pros || []).map((p) => `<li>${fmt(p)}</li>`).join("")}</ul>
            </div>
            <div class="review-block review-cons">
              <div class="fw-600 text-sm" style="color:var(--warning);">短板与避坑提醒</div>
              <ul class="clean-list">${(comp.cons || []).map((cn) => `<li>${fmt(cn)}</li>`).join("")}</ul>
            </div>
          </div>
          <div class="kv-grid">
            <div><span class="muted-text">行政区/板块：</span><strong>${esc(comp.district)} · ${esc(comp.sector)}</strong></div>
            <div><span class="muted-text">对口学区：</span><strong>${esc(comp.school)}</strong></div>
            <div><span class="muted-text">榜单/年代：</span><span>${esc(comp.built)}</span></div>
            <div><span class="muted-text">定位标签：</span><span>${esc(comp.tag)}</span></div>
          </div>
        </div>
      `;
    }

    if (sub === "deals") {
      if (!compDeals.length) {
        return `<div class="muted-text text-xs" style="padding:8px 0;">${STATE.dealsLoadingId === comp.id ? "正在加载该小区逐套实盘明细..." : "暂无明细数据"}</div>`;
      }
      const visibleDeals = STATE.showAllCompDeals ? shownDeals : shownDeals.slice(0, 30);
      return `
        <div class="mobile-cards-block">
          <div class="list-stack">
            ${visibleDeals.map((d) => `
              <div class="hairline-row tnum">
                <div class="row-top">
                  <div class="row-left">
                    <span class="fw-600 text-sm">${esc(d.date)}</span>
                    <button class="link-btn" type="button" onclick="selectLayout('${esc(d.layout_id)}')">${esc(layoutNameMap[d.layout_id] || d.layout_text)}</button>
                  </div>
                  <div class="row-price">${d.total}万 · <span class="unit-accent">${d.unit}w/㎡</span></div>
                </div>
                <div class="row-top text-xs muted-text">
                  <span>${d.area}㎡ · ${esc(d.layout_text)}${d.sub ? " · " + esc(d.sub) : ""}</span>
                  <span>${esc(d.floor || "—")} · ${esc(d.source)}</span>
                </div>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="desktop-table-block table-scroll" style="max-height:420px;">
          <table class="data-table tnum">
            <thead><tr><th>日期</th><th>分期</th><th>户型档</th><th>户型</th><th>面积</th><th>总价</th><th>单价</th><th>楼层/备注</th><th>来源</th></tr></thead>
            <tbody>
              ${visibleDeals.map((d) => `
                <tr>
                  <td>${esc(d.date)}</td><td>${esc(d.sub || "—")}</td>
                  <td><button class="link-btn" type="button" onclick="selectLayout('${esc(d.layout_id)}')">${esc(layoutNameMap[d.layout_id] || "")}</button></td>
                  <td>${esc(d.layout_text)}</td><td>${d.area}㎡</td>
                  <td class="fw-600">${d.total}万</td><td class="unit-accent">${d.unit}w/㎡</td>
                  <td>${esc(d.floor || "—")}</td><td class="muted-text">${esc(d.source)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        ${shownDeals.length > 30 ? `
          <div style="margin-top:10px;text-align:center;">
            <button class="pill-btn" type="button" onclick="STATE_toggleAllCompDeals()">
              ${STATE.showAllCompDeals ? "仅看最近 30 条" : `展开全部 ${shownDeals.length} 条成交`}
            </button>
          </div>
        ` : ""}
      `;
    }

    // gallery
    if (!imgs.length) {
      return `<div class="muted-text text-xs" style="padding:8px 0;">该小区暂无附属实盘图片。</div>`;
    }
    return `
      <div class="gallery-grid">
        ${imgs.map((im, idx) => `
          <div class="thumb-card" onclick="openLightbox(${idx})">
            <img src="${resolveAsset(im.file)}" alt="${esc(im.caption)}" loading="lazy" />
            <div class="thumb-cap">${esc(im.caption)}</div>
          </div>
        `).join("")}
      </div>
    `;
  }

  window.STATE_toggleAllCompDeals = function () {
    STATE.showAllCompDeals = !STATE.showAllCompDeals;
    renderCompoundDetail();
  };

  function renderCompoundDetail() {
    const comp = STATE.core.compounds.find((c) => c.id === STATE.selectedCompId);
    if (!comp) return;

    const compDeals = STATE.dealsCache[comp.id] || [];
    const selLid = STATE.selectedLayoutId;
    const selLayout = selLid === "all" ? null : comp.layouts.find((l) => l.id === selLid);
    const activeSt = selLayout ? (selLayout.stats || {}) : (comp.stats || {});
    const isFav = STATE.favorites.includes(comp.id);

    const shownDealsCount = selLayout
      ? compDeals.filter((d) => d.layout_id === selLayout.id).length
      : (comp.stats?.count || compDeals.length);

    const imgs = [];
    const seenImg = new Set();
    const pushImg = (file, caption) => {
      if (!file || seenImg.has(file)) return;
      seenImg.add(file);
      imgs.push({ file, caption });
    };
    if (selLayout && selLayout.img) pushImg(selLayout.img, `${comp.name} · ${selLayout.name} 户型图`);
    (comp.images || []).forEach((im) => pushImg(im.file, im.caption));
    window.__CUR_GALLERY = imgs;

    const chipBarHtml = `
      <button class="pill-btn ${selLid === "all" ? "active" : ""}" type="button" onclick="resetLayout()">
        全部(${comp.stats?.count || 0})
      </button>
      ${comp.layouts.map((l, idx) => {
        const col = CHART_COLORS[idx % CHART_COLORS.length];
        const act = selLid === l.id;
        return `
          <button class="pill-btn ${act ? "active" : ""}" type="button" onclick="selectLayout('${esc(l.id)}')">
            <span class="dot-swatch" style="background:${col};${act ? "border:1px solid #fff;" : ""}"></span>
            <span>${esc(shortLayoutLabel(l))}</span>
            <span style="opacity:0.78;">(${l.stats?.count || 0})</span>
          </button>
        `;
      }).join("")}
    `;

    document.getElementById("comp-detail").innerHTML = `
      <!-- Merged Compound Hero Card (Top-of-screen Conclusion) -->
      <section class="card">
        <div class="hero-top-row">
          <div class="hero-title-wrap">
            <span class="badge-dist">${esc(comp.district)}</span>
            <h2 class="comp-h2">${esc(comp.name)}</h2>
            <button class="pill-btn pill-ghost mobile-only" type="button" onclick="openPickerSheet()">切换 ▾</button>
            <span class="pill-btn desktop-only" style="cursor:default;">${esc(comp.sector)}</span>
          </div>
          <div class="hero-actions">
            <button class="icon-btn" type="button" onclick="toggleFavCurrent()" aria-label="收藏小区">${isFav ? "★" : "☆"}</button>
            <button class="icon-btn" type="button" onclick="stepCompound(-1)" aria-label="上一个">‹</button>
            <button class="icon-btn" type="button" onclick="stepCompound(1)" aria-label="下一个">›</button>
          </div>
        </div>

        <div class="hero-subline">${esc(comp.district)} · ${esc(comp.sector)} · ${esc(comp.school)} · ${esc(comp.built)}</div>

        <div class="hero-metrics-row tnum">
          <div class="metric-col">
            <div>
              <span class="metric-num-primary">${activeSt.count ? `${activeSt.total_med}` : "—"}</span><span class="metric-unit unit-accent">万(中位)</span>
            </div>
            <div class="metric-cap">总价范围 ${activeSt.count ? `${activeSt.total_min}–${activeSt.total_max}万` : "—"} · ${activeSt.count || 0}套</div>
          </div>
          <div class="metric-col">
            <div>
              <span class="metric-num-secondary">${activeSt.count ? activeSt.unit_med : "—"}</span><span class="metric-unit muted-text">万/㎡</span>
            </div>
            <div class="metric-cap">单价区间 ${activeSt.count ? `${activeSt.unit_min}–${activeSt.unit_max}w` : "—"}</div>
          </div>
        </div>

        ${(selLayout || comp.dual_bath_ok) ? `
          <div class="filter-tag-row">
            ${comp.dual_bath_ok ? `<span class="badge-bath">✓ 含两卫/主卧独卫配置</span>` : ""}
            ${selLayout ? `<span class="text-xs fw-600" style="color:var(--primary);">已单看：${esc(selLayout.name)}</span>
            <button class="pill-btn" type="button" onclick="resetLayout()">重置看全盘 ×</button>` : ""}
          </div>
        ` : ""}
      </section>

      <!-- Integrated Price Trend Card (First Screen Visible) -->
      <section class="card" style="display:flex;flex-direction:column;gap:8px;">
        <div class="card-head-row">
          <h3 class="section-title">实盘分户型走势图</h3>
          <div class="seg-control seg-compact">
            <button class="seg-btn ${STATE.chartMetric === "total" ? "active" : ""}" type="button" onclick="setChartMetric('total')">总价</button>
            <button class="seg-btn ${STATE.chartMetric === "unit" ? "active" : ""}" type="button" onclick="setChartMetric('unit')">单价</button>
          </div>
        </div>
        <div class="chip-scroll">${chipBarHtml}</div>
        ${buildTrendChartSVG(comp, compDeals)}
      </section>

      <!-- Progressive 4-Tab Detail Card -->
      <section class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="seg-control" id="comp-subtabs">
          <button class="seg-btn ${STATE.compSubTab === "layouts" ? "active" : ""}" type="button" onclick="setCompSubTab('layouts')">户型对比 (${comp.layouts.length})</button>
          <button class="seg-btn ${STATE.compSubTab === "review" ? "active" : ""}" type="button" onclick="setCompSubTab('review')">口碑避坑</button>
          <button class="seg-btn ${STATE.compSubTab === "deals" ? "active" : ""}" type="button" onclick="setCompSubTab('deals')">明细 (${shownDealsCount})</button>
          <button class="seg-btn ${STATE.compSubTab === "gallery" ? "active" : ""}" type="button" onclick="setCompSubTab('gallery')">图库 (${imgs.length})</button>
        </div>
        <div>${renderSubTabContent(comp, compDeals, imgs)}</div>
      </section>
    `;

    window.STATE = STATE;
    checkOverflow();
  }

  function renderMatrix() {
    const m = STATE.core.meta;
    const md = STATE.matrixDistrict;
    const dc = m.district_deal_counts || {};
    const distChips = `
      <div class="chip-scroll">
        ${["全部", ...DISTRICTS].map((d) => {
          const n = d === "全部" ? m.total_deals : (dc[d] || 0);
          return `<button class="pill-btn ${md === d ? "active" : ""}" type="button" onclick="STATE_setMatrixDist('${esc(d)}')">${esc(d === "全部" ? `全部5区(${n})` : `${d}(${n})`)}</button>`;
        }).join("")}
      </div>
    `;

    const sectors = md === "全部"
      ? STATE.core.sectors
      : STATE.core.sectors.filter((s) => s.district === md);
    const maxU = Math.max(...sectors.map((s) => s.stats.unit_max || 0), 7.5);
    const sub = STATE.matrixSubTab;
    const budgetKey = STATE.matrixBudget;

    let bodyHtml = "";
    if (sub === "sectors") {
      bodyHtml = `
        <div class="mobile-cards-block list-stack">
          ${sectors.map((s, idx) => {
            const st = s.stats;
            const leftPct = ((st.unit_min / maxU) * 100).toFixed(1);
            const wPct = Math.max(3, ((st.unit_max - st.unit_min) / maxU) * 100).toFixed(1);
            const medPct = ((st.unit_med / maxU) * 100).toFixed(1);
            const col = CHART_COLORS[idx % CHART_COLORS.length];
            return `
              <div class="hairline-row tnum">
                <div class="row-top">
                  <span class="fw-700 text-sm"><span class="badge-dist">${esc(s.district)}</span> ${esc(s.sector)}</span>
                  <span class="unit-accent text-sm">${st.unit_med}w/㎡ · <span class="muted-text fw-600">${st.count}套</span></span>
                </div>
                <div class="row-top text-xs muted-text">
                  <span>单价 ${st.unit_min}–${st.unit_max}w</span>
                  <span>总价 ${st.total_min}–${st.total_max}万</span>
                </div>
                <div class="range-track">
                  <div class="range-fill" style="left:${leftPct}%;width:${wPct}%;background:${col};"></div>
                  <div class="range-med" style="left:${medPct}%;background:${col};"></div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
        <div class="desktop-table-block table-scroll">
          <table class="data-table tnum">
            <thead><tr><th>大区</th><th>板块</th><th>实盘数</th><th>中位单价</th><th>单价跨度</th><th>总价区间</th><th>单价梯队带</th></tr></thead>
            <tbody>
              ${sectors.map((s, idx) => {
                const st = s.stats;
                const leftPct = ((st.unit_min / maxU) * 100).toFixed(1);
                const wPct = Math.max(2, ((st.unit_max - st.unit_min) / maxU) * 100).toFixed(1);
                const medPct = ((st.unit_med / maxU) * 100).toFixed(1);
                const col = CHART_COLORS[idx % CHART_COLORS.length];
                return `
                  <tr>
                    <td><span class="badge-dist">${esc(s.district)}</span></td>
                    <td class="fw-600">${esc(s.sector)}</td><td>${st.count}套</td>
                    <td class="unit-accent">${st.unit_med}w/㎡</td><td>${st.unit_min}–${st.unit_max}w</td>
                    <td>${st.total_min}–${st.total_max}万</td>
                    <td style="min-width:190px;"><div class="range-track"><div class="range-fill" style="left:${leftPct}%;width:${wPct}%;background:${col};"></div><div class="range-med" style="left:${medPct}%;background:${col};"></div></div></td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    } else if (sub === "budget") {
      const matches = [];
      STATE.core.compounds.forEach((c) => {
        if (md !== "全部" && c.district !== md) return;
        c.layouts.forEach((l) => {
          const st = l.stats || {};
          if (!st.count) return;
          if (matchBudget(st.total_min, st.total_max, budgetKey)) matches.push({ c, l, st });
        });
      });
      matches.sort((a, b) => (a.st.unit_med || 0) - (b.st.unit_med || 0));

      bodyHtml = `
        <div class="chip-scroll" style="margin-bottom:8px;">
          ${[["200-500","200–500万"],["u200","200万内"],["200-350","200–350万"],["350-500","350–500万"],["500-800","500–800万"],["800p","800万+"]].map(([k, lbl]) =>
            `<button class="pill-btn ${budgetKey === k ? "active" : ""}" type="button" onclick="STATE_setMatrixBudget('${k}')">${lbl}</button>`
          ).join("")}
        </div>
        <div class="text-xs muted-text" style="margin-bottom:6px;">匹配 ${matches.length} 个小区具体户型 · 点击直接看走势图</div>
        <div class="mobile-cards-block list-stack">
          ${matches.slice(0, 80).map(({ c, l, st }) => `
            <div class="hairline-row tnum" style="cursor:pointer;" onclick="jumpToLayout('${esc(c.id)}','${esc(l.id)}')">
              <div class="row-top">
                <span class="fw-600 text-sm">${esc(c.name)} <span class="muted-text text-xs">· ${esc(c.district)}/${esc(c.sector)}</span></span>
                <span class="unit-accent text-sm">${st.total_med}万 <span class="muted-text text-xs">(${st.unit_med}w)</span></span>
              </div>
              <div class="row-top text-xs">
                <span style="color:var(--primary);">${esc(l.name)}（${st.count}套）</span>
                <span class="muted-text">${st.total_min}–${st.total_max}万</span>
              </div>
            </div>
          `).join("")}
        </div>
        <div class="desktop-table-block table-scroll" style="max-height:520px;">
          <table class="data-table tnum">
            <thead><tr><th>大区</th><th>板块</th><th>小区</th><th>学区</th><th>匹配户型</th><th>样本</th><th>单价中位</th><th>总价(万)</th></tr></thead>
            <tbody>
              ${matches.slice(0, 220).map(({ c, l, st }) => `
                <tr class="clickable" onclick="jumpToLayout('${esc(c.id)}','${esc(l.id)}')">
                  <td>${esc(c.district)}</td><td>${esc(c.sector)}</td><td class="fw-600">${esc(c.name)}</td><td>${esc(c.school)}</td>
                  <td style="color:var(--primary);font-weight:600;">${esc(l.name)}</td><td>${st.count}套</td>
                  <td class="unit-accent">${st.unit_med}w</td><td>${st.total_min}–${st.total_max}万</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    } else {
      const pq = STATE.peerQuery.trim().toLowerCase();
      const peers = STATE.core.peers.filter((p) => {
        if (md !== "全部" && p.district !== md) return false;
        if (!pq) return true;
        return (p.compound + " " + p.sector + " " + p.district).toLowerCase().includes(pq);
      });
      bodyHtml = `
        <div style="margin-bottom:8px;">
          <input type="search" class="text-input" value="${esc(STATE.peerQuery)}" placeholder="搜索其余 ${STATE.core.peers.length} 个小区名或板块..." oninput="STATE_setPeerQuery(this.value)" />
        </div>
        <div class="text-xs muted-text" style="margin-bottom:6px;">匹配 ${peers.length} 个参照小区${peers.length > 100 ? "（显示前 100 条，可输入关键词或选大区精查）" : ""} · 点击跳转全部实盘明细</div>
        <div class="mobile-cards-block list-stack">
          ${peers.slice(0, 100).map((p) => `
            <div class="hairline-row tnum" style="cursor:pointer;" onclick="jumpToDealsCompound('${esc(p.compound)}','${esc(p.district)}')">
              <div class="row-top">
                <span class="fw-600 text-sm" style="color:var(--primary);">${esc(p.compound)}</span>
                <span class="text-sm fw-700">${p.stats.unit_med}w/㎡ <span class="muted-text text-xs fw-600">· ${p.stats.count}套</span></span>
              </div>
              <div class="row-top text-xs muted-text">
                <span>${esc(p.district)} · ${esc(p.sector)}</span>
                <span>总价 ${p.stats.total_min}–${p.stats.total_max}万</span>
              </div>
            </div>
          `).join("")}
        </div>
        <div class="desktop-table-block table-scroll" style="max-height:520px;">
          <table class="data-table tnum">
            <thead><tr><th>大区</th><th>板块</th><th>小区名称</th><th>实盘数</th><th>中位单价</th><th>单价区间</th><th>总价(万)</th></tr></thead>
            <tbody>
              ${peers.slice(0, 200).map((p) => `
                <tr class="clickable" onclick="jumpToDealsCompound('${esc(p.compound)}','${esc(p.district)}')">
                  <td>${esc(p.district)}</td><td>${esc(p.sector)}</td><td class="fw-600" style="color:var(--primary);">${esc(p.compound)}</td>
                  <td>${p.stats.count}套</td><td class="unit-accent">${p.stats.unit_med}w</td>
                  <td>${p.stats.unit_min}–${p.stats.unit_max}w</td><td>${p.stats.total_min}–${p.stats.total_max}万</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    const s4Total = (dc["吴中区"] || 0) + (dc["姑苏区"] || 0) + (dc["吴江区"] || 0) + (dc["相城区"] || 0);
    document.getElementById("tab-matrix").innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="summary-strip tnum">
          <div class="stat-chip">全苏州5区：<strong>${m.total_deals}套</strong>（${m.total_compounds_covered}盘）</div>
          <div class="stat-chip">工业园区：<strong>${dc["工业园区"] || 0}套</strong></div>
          <div class="stat-chip">其余四大区：<strong>${s4Total}套</strong>（吴中${dc["吴中区"]||0} / 吴江${dc["吴江区"]||0} / 姑苏${dc["姑苏区"]||0} / 相城${dc["相城区"]||0}）</div>
        </div>
        ${distChips}
        <div class="seg-control">
          <button class="seg-btn ${sub === "sectors" ? "active" : ""}" type="button" onclick="STATE_setMatrixSub('sectors')">板块价带</button>
          <button class="seg-btn ${sub === "budget" ? "active" : ""}" type="button" onclick="STATE_setMatrixSub('budget')">按预算选户型</button>
          <button class="seg-btn ${sub === "peers" ? "active" : ""}" type="button" onclick="STATE_setMatrixSub('peers')">其余${STATE.core.peers.length}盘</button>
        </div>
        <div>${bodyHtml}</div>
      </div>
    `;
    checkOverflow();
  }

  window.STATE_setMatrixDist = function (d) { STATE.matrixDistrict = d; renderMatrix(); };
  window.STATE_setMatrixSub = function (s) { STATE.matrixSubTab = s; renderMatrix(); };
  window.STATE_setMatrixBudget = function (k) { STATE.matrixBudget = k; renderMatrix(); };
  window.STATE_setPeerQuery = function (q) { STATE.peerQuery = q; renderMatrix(); };

  window.jumpToLayout = function (cid, lid) {
    STATE.district = "全部";
    STATE.sector = "全部";
    STATE.budget = "all";
    STATE.query = "";
    const sEl = document.getElementById("comp-search");
    const bEl = document.getElementById("budget-filter");
    if (sEl) sEl.value = "";
    if (bEl) bEl.value = "all";
    renderDistrictPills();
    renderSectorPills();
    STATE.selectedCompId = cid;
    STATE.selectedLayoutId = lid;
    STATE.compSubTab = "layouts";
    STATE.showAllCompDeals = false;
    switchTab("explore");
  };

  window.jumpToDealsCompound = function (cname, dist) {
    STATE.dealsFilter.district = dist || "全部";
    STATE.dealsFilter.compound = cname;
    STATE.dealsFilter.sector = "全部";
    STATE.dealsPage = 1;
    switchTab("deals");
  };

  function getFilteredDeals() {
    const src = STATE.allDealsCache || [];
    const f = STATE.dealsFilter;
    const q = (f.q || "").trim().toLowerCase();
    const arr = src.filter((d) => {
      if (f.district !== "全部" && d.district !== f.district) return false;
      if (f.sector !== "全部" && d.sector !== f.sector) return false;
      if (f.compound !== "全部" && d.compound !== f.compound) return false;
      if (f.year !== "全部" && d.year !== f.year) return false;
      if (f.areaBucket === "u70" && d.area >= 70) return false;
      if (f.areaBucket === "70-100" && (d.area < 70 || d.area >= 100)) return false;
      if (f.areaBucket === "100-130" && (d.area < 100 || d.area >= 130)) return false;
      if (f.areaBucket === "130-160" && (d.area < 130 || d.area >= 160)) return false;
      if (f.areaBucket === "160p" && d.area < 160) return false;
      if (!q) return true;
      return (d.compound + " " + d.district + " " + d.sector + " " + (d.sub || "") + " " + (d.layout_text || "") + " " + (d.floor || "") + " " + (d.source || "")).toLowerCase().includes(q);
    });
    if (f.sortBy === "date_desc") arr.sort((a, b) => b.date.localeCompare(a.date));
    if (f.sortBy === "date_asc") arr.sort((a, b) => a.date.localeCompare(b.date));
    if (f.sortBy === "unit_desc") arr.sort((a, b) => b.unit - a.unit);
    if (f.sortBy === "unit_asc") arr.sort((a, b) => a.unit - b.unit);
    if (f.sortBy === "total_desc") arr.sort((a, b) => b.total - a.total);
    if (f.sortBy === "total_asc") arr.sort((a, b) => a.total - b.total);
    return arr;
  }

  window.exportFilteredCSV = function () {
    const rows = getFilteredDeals();
    const hdr = ["成交日期", "大区", "板块", "小区", "分期", "户型", "面积(㎡)", "成交总价(万)", "单价(万/㎡)", "楼层/备注", "来源"];
    const csv = [hdr.join(","), ...rows.map((d) =>
      [d.date, d.district, d.sector, d.compound, d.sub, d.layout_text, d.area, d.total, d.unit, d.floor, d.source]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")
    )].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "苏州五区实盘成交筛选明细.csv";
    a.click();
  };

  function renderDealsTab() {
    if (!STATE.allDealsCache) {
      ensureAllDeals();
      document.getElementById("tab-deals").innerHTML = `<div class="card text-sm muted-text">正在按需加载全苏州 5 大区 ${STATE.core?.meta?.total_deals || ""} 条实盘明细库...</div>`;
      return;
    }

    const all = STATE.allDealsCache;
    const f = STATE.dealsFilter;
    const scopedByDist = f.district === "全部" ? all : all.filter((d) => d.district === f.district);
    const sectors = ["全部", ...Array.from(new Set(scopedByDist.map((d) => d.sector)))];
    if (!sectors.includes(f.sector)) f.sector = "全部";
    const scopedBySec = f.sector === "全部" ? scopedByDist : scopedByDist.filter((d) => d.sector === f.sector);
    const compounds = ["全部", ...Array.from(new Set(scopedBySec.map((d) => d.compound))).sort()];

    const activeFilterCnt = [
      f.district !== "全部",
      f.sector !== "全部",
      f.compound !== "全部",
      f.year !== "全部",
      f.areaBucket !== "all",
      f.sortBy !== "date_desc",
    ].filter(Boolean).length;

    const rows = getFilteredDeals();
    const pageSize = 50;
    const maxPage = Math.max(1, Math.ceil(rows.length / pageSize));
    if (STATE.dealsPage > maxPage) STATE.dealsPage = maxPage;
    const slice = rows.slice((STATE.dealsPage - 1) * pageSize, STATE.dealsPage * pageSize);

    document.getElementById("tab-deals").innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="card-head-row">
          <h2 class="section-title tnum">全量实盘明细（${rows.length} / ${all.length}条）</h2>
          <button class="pill-btn pill-primary" type="button" onclick="exportFilteredCSV()">导出 CSV</button>
        </div>

        <div class="deals-toolbar">
          <input type="search" value="${esc(f.q)}" placeholder="搜小区 / 学区 / 楼层..." class="text-input" oninput="STATE_updateDealsFilter('q',this.value)" />
          <button class="pill-btn mobile-only ${activeFilterCnt || STATE.dealsFilterOpen ? "pill-ghost" : ""}" type="button" onclick="STATE_toggleDealsFilter()">
            筛选${activeFilterCnt ? ` (${activeFilterCnt})` : ""} ▾
          </button>
        </div>

        <div class="deals-filters ${STATE.dealsFilterOpen ? "" : "hidden"}">
          <select class="select-input" onchange="STATE_updateDealsFilter('district',this.value)">
            ${["全部", ...DISTRICTS].map((d) => `<option value="${esc(d)}" ${f.district === d ? "selected" : ""}>大区:${esc(d)}</option>`).join("")}
          </select>
          <select class="select-input" onchange="STATE_updateDealsFilter('sector',this.value)">
            ${sectors.map((s) => `<option value="${esc(s)}" ${f.sector === s ? "selected" : ""}>板块:${esc(s)}</option>`).join("")}
          </select>
          <select class="select-input" onchange="STATE_updateDealsFilter('compound',this.value)">
            ${compounds.slice(0, 400).map((c) => `<option value="${esc(c)}" ${f.compound === c ? "selected" : ""}>小区:${esc(c)}</option>`).join("")}
          </select>
          <select class="select-input" onchange="STATE_updateDealsFilter('year',this.value)">
            ${["全部", ...(STATE.core.meta.years || ["2026","2025","2024"])].map((y) => `<option value="${y}" ${f.year === y ? "selected" : ""}>年份:${y}</option>`).join("")}
          </select>
          <select class="select-input" onchange="STATE_updateDealsFilter('areaBucket',this.value)">
            ${[["all","面积:全部"],["u70","<70㎡"],["70-100","70–100㎡"],["100-130","100–130㎡"],["130-160","130–160㎡"],["160p","160㎡+"]].map(([k, l]) =>
              `<option value="${k}" ${f.areaBucket === k ? "selected" : ""}>${l}</option>`
            ).join("")}
          </select>
          <select class="select-input" onchange="STATE_updateDealsFilter('sortBy',this.value,true)">
            ${[["date_desc","日期从新到旧"],["date_asc","日期从旧到新"],["unit_desc","单价从高到低"],["unit_asc","单价从低到高"],["total_desc","总价从高到低"],["total_asc","总价从低到高"]].map(([k, l]) =>
              `<option value="${k}" ${f.sortBy === k ? "selected" : ""}>${l}</option>`
            ).join("")}
          </select>
          ${activeFilterCnt ? `<button class="pill-btn" type="button" onclick="STATE_resetDealsFilter()">清空筛选</button>` : ""}
        </div>

        <div class="mobile-cards-block list-stack">
          ${slice.map((d) => `
            <div class="hairline-row tnum">
              <div class="row-top">
                <span class="fw-600 text-sm">${esc(d.compound)} <span class="muted-text text-xs">· ${esc(d.district)}/${esc(d.sector)}</span></span>
                <span class="row-price">${d.total}万 · <span class="unit-accent">${d.unit}w/㎡</span></span>
              </div>
              <div class="row-top text-xs muted-text">
                <span>${esc(d.date)} · ${d.area}㎡ · ${esc(d.layout_text)}</span>
                <span>${esc(d.floor || "—")} · ${esc(d.source)}</span>
              </div>
            </div>
          `).join("")}
        </div>

        <div class="desktop-table-block table-scroll">
          <table class="data-table tnum">
            <thead><tr><th>日期</th><th>大区</th><th>板块</th><th>小区</th><th>分期</th><th>户型</th><th>面积</th><th>成交总价</th><th>单价</th><th>楼层/备注</th><th>来源</th></tr></thead>
            <tbody>
              ${slice.map((d) => `
                <tr>
                  <td>${esc(d.date)}</td><td>${esc(d.district)}</td><td>${esc(d.sector)}</td><td class="fw-600">${esc(d.compound)}</td>
                  <td>${esc(d.sub || "—")}</td><td>${esc(d.layout_text)}</td><td>${d.area}㎡</td>
                  <td class="fw-600">${d.total}万</td><td class="unit-accent">${d.unit}w/㎡</td>
                  <td>${esc(d.floor || "—")}</td><td class="muted-text">${esc(d.source)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <div class="pager-row text-xs muted-text tnum">
          <span>第 ${STATE.dealsPage} / ${maxPage} 页</span>
          <div style="display:flex;gap:6px;">
            <button class="pill-btn" type="button" onclick="STATE_stepDealsPage(-1, ${maxPage})">上一页</button>
            <button class="pill-btn" type="button" onclick="STATE_stepDealsPage(1, ${maxPage})">下一页</button>
          </div>
        </div>
      </div>
    `;
    checkOverflow();
  }

  window.STATE_toggleDealsFilter = function () {
    STATE.dealsFilterOpen = !STATE.dealsFilterOpen;
    renderDealsTab();
  };

  window.STATE_resetDealsFilter = function () {
    STATE.dealsFilter = { district: "全部", sector: "全部", compound: "全部", year: "全部", areaBucket: "all", q: "", sortBy: "date_desc" };
    STATE.dealsPage = 1;
    renderDealsTab();
  };

  window.STATE_updateDealsFilter = function (key, val, keepPage) {
    STATE.dealsFilter[key] = val;
    if (key === "district") {
      STATE.dealsFilter.sector = "全部";
      STATE.dealsFilter.compound = "全部";
    } else if (key === "sector") {
      STATE.dealsFilter.compound = "全部";
    }
    if (!keepPage) STATE.dealsPage = 1;
    renderDealsTab();
  };

  window.STATE_stepDealsPage = function (delta, maxPage) {
    const next = STATE.dealsPage + delta;
    if (next >= 1 && next <= maxPage) {
      STATE.dealsPage = next;
      renderDealsTab();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  window.STATE_setNbDist = function (d) { STATE.nbDistrict = d; renderNewBuilds(); };

  function renderNewBuilds() {
    const allNbs = STATE.core.new_builds || [];
    const nbd = STATE.nbDistrict;
    const nbs = nbd === "全部" ? allNbs : allNbs.filter((n) => n.district === nbd);
    document.getElementById("tab-newbuilds").innerHTML = `
      <div class="card review-block review-cons" style="display:flex;flex-direction:column;gap:8px;">
        <div class="fw-600 text-sm" style="color:var(--warning);">五大区在售新盘备案价与尾盘参考（共${allNbs.length}个 · 已与二手实盘严格隔离）</div>
        <div class="text-xs muted-text">本页数据仅作预算比选参考，绝不混入前 3 页二手成交统计与走势图。</div>
        <div class="chip-scroll">
          ${["全部", ...DISTRICTS].map((d) => {
            const cnt = d === "全部" ? allNbs.length : allNbs.filter((x) => x.district === d).length;
            return `<button class="pill-btn ${nbd === d ? "active" : ""}" type="button" onclick="STATE_setNbDist('${esc(d)}')">${esc(d)}(${cnt})</button>`;
          }).join("")}
        </div>
      </div>
      ${nbs.map((nb) => `
        <div class="card" style="display:flex;flex-direction:column;gap:10px;margin-top:12px;">
          <div class="row-top">
            <div>
              <h3 class="comp-h2" style="font-size:18px;"><span class="badge-dist" style="margin-right:6px;">${esc(nb.district)}</span>${esc(nb.name)}</h3>
              <div class="text-xs muted-text">${esc(nb.sector)} · ${esc(nb.school)} · ${esc(nb.status)}</div>
            </div>
            <span class="row-price unit-accent tnum">${esc(nb.unit_price_ref)}</span>
          </div>
          <div class="text-xs muted-text">${esc(nb.specs)}</div>
          <ul class="clean-list">${(nb.layouts || []).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
          <div class="two-col-desktop" style="display:grid;gap:8px;">
            <div class="review-block review-pros text-xs"><div class="fw-600" style="color:var(--success);margin-bottom:3px;">优势</div>${fmt(nb.pros)}</div>
            <div class="review-block review-cons text-xs"><div class="fw-600" style="color:var(--warning);margin-bottom:3px;">提醒</div>${fmt(nb.cons)}</div>
          </div>
          ${(nb.images && nb.images.length) ? `
            <div class="gallery-grid">
              ${nb.images.map((im) => `
                <div class="thumb-card" onclick="openStandaloneLb('${esc(im.file)}','${esc(im.caption)}')">
                  <img src="${resolveAsset(im.file)}" alt="${esc(im.caption)}" loading="lazy" />
                  <div class="thumb-cap">${esc(im.caption)}</div>
                </div>
              `).join("")}
            </div>
          ` : ""}
        </div>
      `).join("")}
    `;
    checkOverflow();
  }

  window.switchTab = function (t) {
    STATE.tab = t;
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === t);
    });
    ["explore", "matrix", "deals", "newbuilds"].forEach((id) => {
      document.getElementById("tab-" + id).classList.toggle("hidden", id !== t);
    });
    if (t === "explore") renderExplore();
    if (t === "matrix") renderMatrix();
    if (t === "deals") renderDealsTab();
    if (t === "newbuilds") renderNewBuilds();
    window.scrollTo({ top: 0 });
  };

  /* Lightbox with Touch Swipe & 2x Zoom */
  window.openLightbox = function (idx) {
    STATE.lbList = window.__CUR_GALLERY || [];
    STATE.lbIdx = idx;
    STATE.lbZoomed = false;
    showLb();
  };

  window.openLightboxByFile = function (fn) {
    const list = window.__CUR_GALLERY || [];
    const idx = Math.max(0, list.findIndex((x) => x.file === fn));
    window.openLightbox(idx);
  };

  window.openStandaloneLb = function (fn, cap) {
    STATE.lbList = [{ file: fn, caption: cap }];
    STATE.lbIdx = 0;
    STATE.lbZoomed = false;
    showLb();
  };

  function showLb() {
    const it = STATE.lbList[STATE.lbIdx];
    if (!it) return;
    document.getElementById("lb-img").src = resolveAsset(it.file);
    document.getElementById("lb-caption").textContent = `${it.caption} (${STATE.lbIdx + 1}/${STATE.lbList.length})`;
    const stage = document.getElementById("lb-stage");
    stage.classList.toggle("zoomed", STATE.lbZoomed);
    document.getElementById("lb-zoom-btn").textContent = STATE.lbZoomed ? "还原" : "放大";
    document.getElementById("lightbox").classList.add("open");
  }

  window.toggleLightboxZoom = function () {
    STATE.lbZoomed = !STATE.lbZoomed;
    const stage = document.getElementById("lb-stage");
    stage.classList.toggle("zoomed", STATE.lbZoomed);
    document.getElementById("lb-zoom-btn").textContent = STATE.lbZoomed ? "还原" : "放大";
  };

  window.stepLightbox = function (d) {
    if (!STATE.lbList.length) return;
    STATE.lbIdx = (STATE.lbIdx + d + STATE.lbList.length) % STATE.lbList.length;
    STATE.lbZoomed = false;
    showLb();
  };

  window.closeLightbox = function () {
    document.getElementById("lightbox").classList.remove("open");
  };

  let touchStartX = 0;
  const lbStage = document.getElementById("lb-stage");
  if (lbStage) {
    lbStage.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
    }, { passive: true });
    lbStage.addEventListener("touchend", (e) => {
      if (STATE.lbZoomed || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (dx > 50) window.stepLightbox(-1);
      else if (dx < -50) window.stepLightbox(1);
    }, { passive: true });
  }

  /* Install Prompt & Service Worker */
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    STATE.deferredPrompt = e;
    const btn = document.getElementById("install-btn");
    if (btn) btn.textContent = "安装App";
  });

  window.triggerInstall = async function () {
    if (STATE.deferredPrompt) {
      STATE.deferredPrompt.prompt();
      try { await STATE.deferredPrompt.userChoice; } catch (_) {}
      STATE.deferredPrompt = null;
      return;
    }
    document.getElementById("install-modal").classList.add("open");
  };

  window.closeInstallModal = function () {
    document.getElementById("install-modal").classList.remove("open");
  };

  window.applySwUpdate = function () {
    if (STATE.swWaiting) {
      STATE.swWaiting.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  };

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      if (reg.waiting) {
        STATE.swWaiting = reg.waiting;
        document.getElementById("sw-toast").classList.remove("hidden");
      }
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            STATE.swWaiting = nw;
            document.getElementById("sw-toast").classList.remove("hidden");
          }
        });
      });
    }).catch(() => {});

    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "PWA_UPDATED") {
        document.getElementById("sw-toast").classList.remove("hidden");
      }
    });
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }

  window.addEventListener("resize", () => {
    if (STATE.core && STATE.tab === "explore") renderCompoundDetail();
    else checkOverflow();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      window.closeLightbox();
      window.closeInstallModal();
      window.closePickerSheet();
    }
    if (document.getElementById("lightbox").classList.contains("open")) {
      if (e.key === "ArrowLeft") window.stepLightbox(-1);
      if (e.key === "ArrowRight") window.stepLightbox(1);
    }
  });

  async function boot() {
    loadPrefs();
    registerSW();
    try {
      const resp = await fetch("./data/core.json");
      if (!resp.ok) throw new Error("Failed loading ./data/core.json HTTP " + resp.status);
      STATE.core = await resp.json();

      const params = new URLSearchParams(window.location.search);
      const qComp = params.get("comp");
      const qDist = params.get("dist");
      const qTab = params.get("tab");
      const qSubTab = params.get("subtab");
      const qMSub = params.get("msub");
      const qLayout = params.get("layout");
      const qDrawer = params.get("drawer");

      if (qDist && DISTRICTS.includes(qDist)) {
        STATE.district = qDist;
      }

      const filtered = getFilteredCompounds();
      let initialComp = filtered.find((c) => c.id === "zhongyangjingcheng") || filtered[0] || STATE.core.compounds[0];
      if (qComp) {
        const hit = STATE.core.compounds.find((c) => c.id === qComp || c.name === qComp);
        if (hit) initialComp = hit;
      }
      STATE.selectedCompId = initialComp ? initialComp.id : "";
      if (qLayout && initialComp && initialComp.layouts.some((l) => l.id === qLayout)) {
        STATE.selectedLayoutId = qLayout;
      }
      if (qSubTab && ["layouts", "review", "deals", "gallery"].includes(qSubTab)) {
        STATE.compSubTab = qSubTab;
      }
      if (qMSub && ["sectors", "budget", "peers"].includes(qMSub)) {
        STATE.matrixSubTab = qMSub;
      }

      renderHeaderMeta();
      renderDistrictPills();
      renderSectorPills();

      if (qTab && ["explore", "matrix", "deals", "newbuilds"].includes(qTab)) {
        window.switchTab(qTab);
      } else {
        window.switchTab("explore");
      }

      if (qDrawer === "1" && STATE.tab === "explore") {
        window.openPickerSheet();
      }
    } catch (err) {
      window.__recordPwaError("Boot failed: " + err);
      document.getElementById("comp-detail").innerHTML = `<div class="card">加载数据失败：${esc(err)}</div>`;
    }
  }

  boot();
})();
