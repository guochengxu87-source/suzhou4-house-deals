(function () {
  "use strict";

  const CHART_COLORS = [
    "#3072f6",
    "#00ae66",
    "#f59e0b",
    "#8b5cf6",
    "#ec4899",
    "#06b6d4",
  ];

  const DISTRICTS = ["工业园区", "吴中区", "姑苏区", "吴江区", "相城区"];

  const BUDGET_OPTS = [
    ["all", "不限总价"],
    ["200-500", "200–500万"],
    ["u200", "200万内"],
    ["200-350", "200–350万"],
    ["350-500", "350–500万"],
    ["500-800", "500–800万"],
    ["800p", "800万+"],
  ];

  const SORT_OPTS = [
    ["deals_desc", "成交量最高（默认）"],
    ["trend_desc", "2026年内企稳/回升优先"],
    ["yield_desc", "租售比从高到低"],
    ["unit_asc", "单价从低到高"],
    ["unit_desc", "单价从高到低"],
    ["total_asc", "总价从低到高"],
    ["total_desc", "总价从高到低"],
  ];

  const STATE = {
    core: null,
    tab: "explore",          // 'explore' | 'deals' | 'matrix' | 'newbuilds'
    view: "list",            // 'list' | 'detail' (mobile master-detail)
    feedScrollY: 0,
    openPanel: "",           // '' | 'area' | 'price' | 'more' | 'sort'
    pendingDistrict: "全部",
    district: "全部",
    sector: "全部",
    budget: "all",
    dualOnly: false,
    hasImgOnly: false,
    favOnly: false,
    schoolFilter: "all",     // 'all' | 't1' | 't12'
    trendOnly: false,
    highLiqOnly: false,
    sortBy: "deals_desc",
    query: "",
    feedLimit: 40,
    selectedCompId: "",
    selectedLayoutId: "all",
    chartMetric: "total",
    showLegacyYears: false,
    showAllCompDeals: false,
    activeAnchor: "trend",
    compareIds: [],
    calc: { homeType: "first", dpRatio: 15, loanType: "combo", years: 30, customPrice: null, customArea: null, boundKey: "" },
    dealsCache: {},
    dealsLoadingId: "",
    allDealsCache: null,
    allDealsLoading: false,
    dealsPage: 1,
    dealsFilterOpen: false,
    dealsFilter: { district: "全部", sector: "全部", compound: "全部", year: "2026", areaBucket: "all", q: "", sortBy: "date_desc" },
    matrixSubTab: "sectors",
    matrixDistrict: "全部",
    matrixBudget: "200-500",
    matrixSchoolFilter: "all",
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
      const pkRaw = localStorage.getItem("sz5_pwa_pk");
      if (pkRaw) {
        const parr = JSON.parse(pkRaw);
        if (Array.isArray(parr)) STATE.compareIds = parr.slice(0, 4);
      }
    } catch (_) {}
  }

  function saveFavs() {
    try { localStorage.setItem("sz5_pwa_favs", JSON.stringify(STATE.favorites)); } catch (_) {}
  }

  function saveCompare() {
    try { localStorage.setItem("sz5_pwa_pk", JSON.stringify(STATE.compareIds)); } catch (_) {}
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

  function resolveThumb(relPath) {
    if (!relPath) return "";
    const clean = relPath.replace(/^\.\//, "").replace(/^\/+/, "");
    if (STATE.thumbs && STATE.thumbs[clean]) return STATE.thumbs[clean];
    return resolveAsset(relPath);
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
        const nodes = document.querySelectorAll("header, main, nav, .card, .chart-wrap, .bk-card-item");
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

  function shortDistrict(d) {
    if (d === "工业园区") return "园区";
    return String(d || "").replace(/区$/, "");
  }

  function hasFloorplanOrImg(c) {
    return (c.images || []).some((im) => im.kind !== "table") || (c.layouts || []).some((l) => l.img);
  }

  function getCompCoverImg(c) {
    const fp = (c.images || []).find((im) => im.kind === "floorplan")
      || (c.images || []).find((im) => im.kind !== "table");
    if (fp && fp.file) return fp.file;
    const ly = (c.layouts || []).find((l) => l.img);
    return ly ? ly.img : "";
  }

  function getSchoolTierCode(c) {
    const s = String(c.dossier?.school_tier || "");
    if (/T1|第一梯队/.test(s)) return "T1";
    if (/T2|第二梯队|准一梯队/.test(s)) return "T2";
    if (/T3|第三梯队/.test(s)) return "T3";
    return "OTHER";
  }

  function shortSchoolBadge(c) {
    const raw = String(c.dossier?.school_tier || c.school || "片区校网").trim();
    const clean = raw.replace(/（.*?）|\(.*?\)/g, "").trim();
    return clean.length > 18 ? clean.slice(0, 18) + "…" : clean;
  }

  function getFilteredCompounds() {
    const comps = STATE.core ? STATE.core.compounds : [];
    const q = STATE.query.trim().toLowerCase();
    const list = comps.filter((c) => {
      if (STATE.favOnly && !STATE.favorites.includes(c.id)) return false;
      if (STATE.district !== "全部" && c.district !== STATE.district) return false;
      if (STATE.sector !== "全部" && c.sector !== STATE.sector) return false;
      if (STATE.dualOnly && !c.dual_bath_ok) return false;
      if (STATE.hasImgOnly && !hasFloorplanOrImg(c)) return false;
      if (STATE.schoolFilter === "t1" && getSchoolTierCode(c) !== "T1") return false;
      if (STATE.schoolFilter === "t12" && !["T1", "T2"].includes(getSchoolTierCode(c))) return false;
      if (STATE.trendOnly) {
        const sp = c.specs || {};
        if (sp.trend_dir !== "up" && !(sp.trend_dir === "flat" && (sp.trend_pct || 0) >= -0.8)) return false;
      }
      if (STATE.highLiqOnly) {
        const lg = c.specs?.liquidity_grade || "";
        if (lg !== "S" && lg !== "A" && (c.stats?.count || 0) < 18) return false;
      }
      const st = c.stats || {};
      if (!matchBudget(st.total_min, st.total_max, STATE.budget)) return false;
      if (!q) return true;
      const sp = c.specs || {};
      const blob = [
        c.name, c.district, c.sector, c.subdistrict, c.school, c.pm || "", c.tag, c.summary, c.dual_bath_status || "",
        sp.metro || "", sp.built_year || "", sp.age_tag || "", sp.building_form || "",
        c.dossier?.school_tier || "", c.dossier?.commerce || "", c.dossier?.medical || "",
        c.dossier?.land_history || "", c.dossier?.quality_sound || "", c.dossier?.pm_level || "",
        c.dossier?.demographics || "", c.dossier?.env_internal || "", c.dossier?.extra_risks || "",
        ...(c.layouts || []).map((l) => l.name + " " + l.rooms + " " + l.area_range),
      ].join(" ").toLowerCase();
      return blob.includes(q);
    });

    if (STATE.sortBy === "deals_desc") list.sort((a, b) => (b.stats?.count || 0) - (a.stats?.count || 0));
    if (STATE.sortBy === "trend_desc") {
      const rankDir = (c) => (c.specs?.trend_dir === "up" ? 3 : (c.specs?.trend_dir === "flat" ? 2 : (c.specs?.trend_dir === "down" ? 0 : 1)));
      list.sort((a, b) => (rankDir(b) - rankDir(a)) || ((b.specs?.trend_pct || -99) - (a.specs?.trend_pct || -99)) || ((b.stats?.count || 0) - (a.stats?.count || 0)));
    }
    if (STATE.sortBy === "yield_desc") list.sort((a, b) => (b.specs?.rent_yield_pct || 0) - (a.specs?.rent_yield_pct || 0));
    if (STATE.sortBy === "unit_asc") list.sort((a, b) => (a.stats?.unit_med || 99) - (b.stats?.unit_med || 99));
    if (STATE.sortBy === "unit_desc") list.sort((a, b) => (b.stats?.unit_med || 0) - (a.stats?.unit_med || 0));
    if (STATE.sortBy === "total_asc") list.sort((a, b) => (a.stats?.total_med || 9999) - (b.stats?.total_med || 9999));
    if (STATE.sortBy === "total_desc") list.sort((a, b) => (b.stats?.total_med || 0) - (a.stats?.total_med || 0));
    return list;
  }

  function renderHeaderMeta() {
    const m = STATE.core.meta;
    const cutoff = (m.date_range || "").split("至").pop().trim();
    const lbl = document.getElementById("cutoff-label");
    if (lbl) lbl.textContent = `纯实盘 · ${m.total_deals}套(${m.stats_scope || "2026"}) · 5大区(${m.total_compounds_covered}盘) · 截至${cutoff.slice(2)}`;
  }

  /* =========================================================
     BEIKE 4-COLUMN DROPDOWN FILTER BAR & QUICK TAGS
     ========================================================= */
  function updateFilterTriggers() {
    const areaLbl = STATE.sector !== "全部" ? STATE.sector : (STATE.district !== "全部" ? STATE.district : "区域");
    const priceObj = BUDGET_OPTS.find((x) => x[0] === STATE.budget);
    const priceLbl = STATE.budget === "all" ? "总价" : (priceObj ? priceObj[1] : "总价");
    const moreCnt = [
      STATE.dualOnly, STATE.hasImgOnly, STATE.favOnly,
      STATE.schoolFilter !== "all", STATE.trendOnly, STATE.highLiqOnly,
    ].filter(Boolean).length;
    const moreLbl = moreCnt ? `已选(${moreCnt})` : "两卫/筛选";
    const sortObj = SORT_OPTS.find((x) => x[0] === STATE.sortBy);
    const sortLbl = STATE.sortBy === "deals_desc" ? "排序" : (sortObj ? sortObj[1].replace("（默认）", "") : "排序");

    const map = [
      ["area", areaLbl, STATE.district !== "全部" || STATE.sector !== "全部"],
      ["price", priceLbl, STATE.budget !== "all"],
      ["more", moreLbl, moreCnt > 0],
      ["sort", sortLbl, STATE.sortBy !== "deals_desc"],
    ];
    map.forEach(([k, text, hasVal]) => {
      const btn = document.getElementById("flt-btn-" + k);
      const lbl = document.getElementById("flt-lbl-" + k);
      if (lbl) lbl.textContent = text;
      if (btn) {
        btn.classList.toggle("has-val", hasVal);
        btn.classList.toggle("open", STATE.openPanel === k);
      }
    });
  }

  function renderQuickTags() {
    const el = document.getElementById("bk-quick-tags");
    if (!el) return;
    const is200Dual = STATE.budget === "200-500" && STATE.dualOnly;
    const isSchoolStrong = STATE.schoolFilter === "t12";
    const tags = [
      `<button class="bk-qtag bk-qtag-green ${is200Dual ? "active" : ""}" type="button" onclick="quickPreset200Dual()">✓ 200-500万双卫</button>`,
      `<button class="bk-qtag ${isSchoolStrong ? "active" : ""}" type="button" onclick="quickToggleSchoolT12()">🎓 T1-T2强学区</button>`,
      `<button class="bk-qtag ${STATE.trendOnly ? "active" : ""}" type="button" onclick="quickToggleFlag('trendOnly')">↗ 年内企稳</button>`,
      ...DISTRICTS.map((d) =>
        `<button class="bk-qtag ${STATE.district === d && STATE.sector === "全部" ? "active" : ""}" type="button" onclick="quickToggleDistrict('${esc(d)}')">${esc(d)}</button>`
      ),
      `<button class="bk-qtag ${STATE.hasImgOnly ? "active" : ""}" type="button" onclick="quickToggleFlag('hasImgOnly')">有户型图</button>`,
      `<button class="bk-qtag ${STATE.favOnly ? "active" : ""}" type="button" onclick="quickToggleFlag('favOnly')">★ 收藏(${STATE.favorites.length})</button>`,
    ];
    el.innerHTML = tags.join("");
  }

  window.quickToggleSchoolT12 = function () {
    STATE.schoolFilter = STATE.schoolFilter === "t12" ? "all" : "t12";
    STATE.feedLimit = 40;
    refreshFeedUI();
  };

  window.quickPreset200Dual = function () {
    if (STATE.budget === "200-500" && STATE.dualOnly) {
      STATE.budget = "all";
      STATE.dualOnly = false;
    } else {
      STATE.budget = "200-500";
      STATE.dualOnly = true;
    }
    STATE.feedLimit = 40;
    refreshFeedUI();
  };

  window.quickToggleDistrict = function (d) {
    if (STATE.district === d && STATE.sector === "全部") {
      STATE.district = "全部";
    } else {
      STATE.district = d;
      STATE.sector = "全部";
    }
    STATE.feedLimit = 40;
    refreshFeedUI();
  };

  window.quickToggleFlag = function (key) {
    STATE[key] = !STATE[key];
    STATE.feedLimit = 40;
    refreshFeedUI();
  };

  window.toggleFilterPanel = function (panel) {
    if (STATE.openPanel === panel) {
      closeFilterPanel();
      return;
    }
    STATE.openPanel = panel;
    if (panel === "area") STATE.pendingDistrict = STATE.district;
    updateFilterTriggers();
    renderFilterDropdown();
    document.getElementById("bk-dropdown-backdrop").classList.add("open");
  };

  window.closeFilterPanel = function () {
    STATE.openPanel = "";
    document.getElementById("bk-dropdown-backdrop").classList.remove("open");
    updateFilterTriggers();
  };

  function renderFilterDropdown() {
    const panel = document.getElementById("bk-dd-panel");
    const kind = STATE.openPanel;
    const comps = STATE.core.compounds;

    if (kind === "area") {
      const pd = STATE.pendingDistrict;
      const dc = STATE.core.meta.district_core_counts || {};
      const scopedComps = pd === "全部" ? comps : comps.filter((c) => c.district === pd);
      const secCounts = {};
      scopedComps.forEach((c) => { secCounts[c.sector] = (secCounts[c.sector] || 0) + 1; });
      const secs = Object.keys(secCounts).sort((a, b) => secCounts[b] - secCounts[a]);

      panel.innerHTML = `
        <div class="bk-cascade">
          <div class="bk-cascade-left">
            ${["全部", ...DISTRICTS].map((d) => {
              const cnt = d === "全部" ? comps.length : (dc[d] || 0);
              return `<button class="bk-opt-item ${pd === d ? "active" : ""}" type="button" onclick="pickPendingDistrict('${esc(d)}')">
                <span>${d === "全部" ? "全部5区" : esc(d)}</span>
                <span class="muted-text text-xs tnum">${cnt}</span>
              </button>`;
            }).join("")}
          </div>
          <div class="bk-cascade-right">
            <button class="bk-opt-item ${STATE.district === pd && STATE.sector === "全部" ? "active" : ""}" type="button" onclick="applyArea('${esc(pd)}','全部')">
              <span>${pd === "全部" ? "全苏州不限板块" : esc(pd) + "·不限板块"}</span>
              <span class="muted-text text-xs tnum">${scopedComps.length}盘</span>
            </button>
            ${secs.map((s) => `
              <button class="bk-opt-item ${STATE.district === pd && STATE.sector === s ? "active" : ""}" type="button" onclick="applyArea('${esc(pd)}','${esc(s)}')">
                <span>${esc(s)}</span>
                <span class="muted-text text-xs tnum">${secCounts[s]}盘</span>
              </button>
            `).join("")}
          </div>
        </div>
      `;
      return;
    }

    if (kind === "price") {
      panel.innerHTML = `
        <div class="bk-dd-grid">
          <div class="fw-700 text-sm">按实盘总价预算筛选</div>
          <div class="bk-chip-grid">
            ${BUDGET_OPTS.map(([k, lbl]) => `
              <button class="bk-chip-opt ${STATE.budget === k ? "active" : ""}" type="button" onclick="applyPrice('${k}')">${lbl}</button>
            `).join("")}
          </div>
        </div>
      `;
      return;
    }

    if (kind === "more") {
      panel.innerHTML = `
        <div class="bk-dd-grid">
          <div class="fw-700 text-sm">房型、流通与收藏</div>
          <div class="bk-chip-grid">
            <button class="bk-chip-opt ${STATE.dualOnly ? "active" : ""}" type="button" onclick="toggleMoreOpt('dualOnly')">✓ 仅双卫/独卫</button>
            <button class="bk-chip-opt ${STATE.hasImgOnly ? "active" : ""}" type="button" onclick="toggleMoreOpt('hasImgOnly')">有实拍户型图</button>
            <button class="bk-chip-opt ${STATE.favOnly ? "active" : ""}" type="button" onclick="toggleMoreOpt('favOnly')">★ 收藏(${STATE.favorites.length})</button>
            <button class="bk-chip-opt ${STATE.trendOnly ? "active" : ""}" type="button" onclick="toggleMoreOpt('trendOnly')">↗ 年内企稳/回升</button>
            <button class="bk-chip-opt ${STATE.highLiqOnly ? "active" : ""}" type="button" onclick="toggleMoreOpt('highLiqOnly')">🔥 S-A级高流通</button>
          </div>
          <div class="fw-700 text-sm" style="margin-top:4px;">对口学区梯队定级</div>
          <div class="bk-chip-grid">
            <button class="bk-chip-opt ${STATE.schoolFilter === "all" ? "active" : ""}" type="button" onclick="setSchoolFilter('all')">不限学区</button>
            <button class="bk-chip-opt ${STATE.schoolFilter === "t1" ? "active" : ""}" type="button" onclick="setSchoolFilter('t1')">🎓 仅T1第一梯队</button>
            <button class="bk-chip-opt ${STATE.schoolFilter === "t12" ? "active" : ""}" type="button" onclick="setSchoolFilter('t12')">🎓 T1-T2强学区</button>
          </div>
        </div>
        <div class="bk-dd-footer">
          <button class="bk-dd-reset" type="button" onclick="resetMoreOpts()">重置</button>
          <button class="bk-dd-confirm" type="button" onclick="closeFilterPanel()">确定查看</button>
        </div>
      `;
      return;
    }

    if (kind === "sort") {
      panel.innerHTML = `
        <div style="overflow-y:auto;">
          ${SORT_OPTS.map(([k, lbl]) => `
            <button class="bk-opt-item ${STATE.sortBy === k ? "active" : ""}" type="button" onclick="applySort('${k}')">
              <span>${lbl}</span>
              ${STATE.sortBy === k ? `<span style="color:var(--primary);">✓</span>` : ""}
            </button>
          `).join("")}
        </div>
      `;
    }
  }

  window.pickPendingDistrict = function (d) {
    STATE.pendingDistrict = d;
    renderFilterDropdown();
  };

  window.applyArea = function (d, s) {
    STATE.district = d;
    STATE.sector = s;
    STATE.feedLimit = 40;
    closeFilterPanel();
    refreshFeedUI();
  };

  window.applyPrice = function (k) {
    STATE.budget = k;
    STATE.feedLimit = 40;
    closeFilterPanel();
    refreshFeedUI();
  };

  window.toggleMoreOpt = function (key) {
    STATE[key] = !STATE[key];
    STATE.feedLimit = 40;
    renderFilterDropdown();
    refreshFeedUI();
  };

  window.setSchoolFilter = function (val) {
    STATE.schoolFilter = val;
    STATE.feedLimit = 40;
    renderFilterDropdown();
    refreshFeedUI();
  };

  window.resetMoreOpts = function () {
    STATE.dualOnly = false;
    STATE.hasImgOnly = false;
    STATE.favOnly = false;
    STATE.schoolFilter = "all";
    STATE.trendOnly = false;
    STATE.highLiqOnly = false;
    STATE.feedLimit = 40;
    renderFilterDropdown();
    refreshFeedUI();
  };

  window.applySort = function (k) {
    STATE.sortBy = k;
    STATE.feedLimit = 40;
    closeFilterPanel();
    refreshFeedUI();
  };

  window.onSearchInput = function () {
    const inp = document.getElementById("comp-search");
    STATE.query = inp ? inp.value : "";
    const clr = document.getElementById("search-clear-btn");
    if (clr) clr.classList.toggle("hidden", !STATE.query);
    STATE.feedLimit = 40;
    refreshFeedUI();
  };

  window.clearSearch = function () {
    const inp = document.getElementById("comp-search");
    if (inp) inp.value = "";
    STATE.query = "";
    const clr = document.getElementById("search-clear-btn");
    if (clr) clr.classList.add("hidden");
    refreshFeedUI();
  };

  window.resetAllFilters = function () {
    STATE.district = "全部";
    STATE.sector = "全部";
    STATE.budget = "all";
    STATE.dualOnly = false;
    STATE.hasImgOnly = false;
    STATE.favOnly = false;
    STATE.schoolFilter = "all";
    STATE.trendOnly = false;
    STATE.highLiqOnly = false;
    STATE.sortBy = "deals_desc";
    STATE.query = "";
    const inp = document.getElementById("comp-search");
    if (inp) inp.value = "";
    const clr = document.getElementById("search-clear-btn");
    if (clr) clr.classList.add("hidden");
    refreshFeedUI();
  };

  function refreshFeedUI() {
    updateFilterTriggers();
    renderQuickTags();
    renderFeedList();
  }

  /* =========================================================
     BEIKE COMPOUND FEED RENDERING
     ========================================================= */
  function renderFeedList() {
    const list = getFilteredCompounds();
    const q = STATE.query.trim().toLowerCase();
    const hasFilter = STATE.district !== "全部" || STATE.sector !== "全部" || STATE.budget !== "all" || STATE.dualOnly || STATE.hasImgOnly || STATE.favOnly || !!q;

    // Also find matching peer compounds if user typed a search query!
    let peerHits = [];
    if (q.length >= 1) {
      peerHits = STATE.core.peers.filter((p) => {
        if (STATE.district !== "全部" && p.district !== STATE.district) return false;
        return (p.compound + " " + p.sector + " " + p.district).toLowerCase().includes(q);
      }).slice(0, 20);
    }

    const metaEl = document.getElementById("bk-feed-meta");
    if (metaEl) {
      metaEl.innerHTML = `
        <span class="tnum">为您找到 <strong style="color:var(--ink);">${list.length}</strong> 个主力深度小区${peerHits.length ? ` + ${peerHits.length} 个参照盘` : ""}</span>
        ${hasFilter ? `<button class="link-btn" type="button" onclick="resetAllFilters()">清空条件</button>` : `<span class="tnum">共 ${STATE.core.meta.total_deals} 套实盘</span>`}
      `;
    }

    const feedEl = document.getElementById("comp-feed");
    if (!list.length && !peerHits.length) {
      feedEl.innerHTML = `
        <div style="padding:36px 16px;text-align:center;">
          <div class="fw-600" style="margin-bottom:6px;">没有找到符合条件的小区</div>
          <div class="text-xs muted-text" style="margin-bottom:12px;">可以放宽总价范围或切换大区重试</div>
          <button class="bk-btn-sm bk-btn-primary" type="button" onclick="resetAllFilters()">重置全部筛选</button>
        </div>
      `;
      checkOverflow();
      return;
    }

    const visible = list.slice(0, STATE.feedLimit);
    let html = visible.map((c) => {
      const st = c.stats || {};
      const sp = c.specs || {};
      const cover = getCompCoverImg(c);
      const isFav = STATE.favorites.includes(c.id);
      const isPk = STATE.compareIds.includes(c.id);
      const isSelDesk = c.id === STATE.selectedCompId;
      const thumbHtml = cover
        ? `<img src="${resolveThumb(cover)}" alt="${esc(c.name)}" /><span class="bk-thumb-badge">${esc(shortDistrict(c.district))}</span>`
        : `<div class="bk-thumb-placeholder">
             <div class="bk-thumb-ph-dist">${esc(c.district)}</div>
             <div class="bk-thumb-ph-cnt tnum">${st.count || 0}套</div>
             <div class="bk-thumb-ph-sub">${c.stats_scope === "2024–2025" ? "24–25样本" : "2026实盘"}</div>
           </div>`;

      const tags = [];
      if (sp.trend_dir === "up") tags.push(`<span class="bk-tag bk-tag-up">↗企稳+${sp.trend_pct}%</span>`);
      else if (sp.trend_dir === "flat") tags.push(`<span class="bk-tag bk-tag-flat">→横盘筑底</span>`);
      else if (sp.trend_dir === "down") tags.push(`<span class="bk-tag bk-tag-down">↘${sp.trend_pct}%</span>`);
      if (c.dual_bath_ok) tags.push(`<span class="bk-tag bk-tag-green">双卫独卫</span>`);
      if (cover) tags.push(`<span class="bk-tag bk-tag-blue">户型图</span>`);
      if ((st.count || 0) >= 25 || sp.liquidity_grade === "S") tags.push(`<span class="bk-tag bk-tag-amber">S级高流通</span>`);
      tags.push(`<span class="bk-tag">${c.layouts.length}个户型</span>`);

      const bandStr = (sp.p25_total && sp.p75_total && sp.p25_total < sp.p75_total)
        ? `主力 ${sp.p25_total}–${sp.p75_total}万`
        : `${st.total_min ?? "—"}–${st.total_max ?? "—"}万`;
      const meta2Parts = [`🎓 ${shortSchoolBadge(c)}`];
      if (sp.metro && sp.metro !== "自驾/公交主干网") meta2Parts.push(`🚇 ${sp.metro}`);
      else if (sp.age_tag) meta2Parts.push(sp.age_tag);

      return `
        <article class="bk-card-item ${isSelDesk ? "selected-desk" : ""}" onclick="openCompound('${esc(c.id)}')">
          <div class="bk-thumb-box">${thumbHtml}</div>
          <div class="bk-card-body">
            <div class="bk-card-title-row">
              <div class="bk-card-name">${isFav ? "★ " : ""}${esc(c.name)}</div>
              <button class="bk-pk-mini ${isPk ? "active" : ""}" type="button" data-pk-id="${esc(c.id)}" onclick="toggleCompare('${esc(c.id)}', event)">${isPk ? "✓已加" : "+对比"}</button>
            </div>
            <div class="bk-card-sub">${esc(c.district)} · ${esc(c.sector)} · ${st.count || 0}套实盘${sp.built_year ? " · " + esc(sp.built_year) : ""}</div>
            <div class="bk-card-meta2">${esc(meta2Parts.join(" · "))}</div>
            <div class="bk-tag-row">${tags.slice(0, 4).join("")}</div>
            <div class="bk-price-row tnum">
              <div>
                <span class="bk-price-main">${st.total_med ?? "—"}<span class="bk-price-unit-sm">万</span></span>
                <span class="bk-price-sub" style="margin-left:6px;">${st.unit_med ?? "—"}万/㎡</span>
              </div>
              <span class="bk-price-sub">${esc(bandStr)}</span>
            </div>
          </div>
        </article>
      `;
    }).join("");

    if (list.length > STATE.feedLimit) {
      html += `
        <div style="padding:14px 0;text-align:center;">
          <button class="bk-btn-sm" type="button" onclick="loadMoreFeed()">加载更多小区（已显示 ${visible.length}/${list.length}）</button>
        </div>
      `;
    }

    if (peerHits.length) {
      html += `<div class="bk-peer-divider">更多参照小区（点击查看逐套真实成交）</div>`;
      html += peerHits.map((p) => `
        <article class="bk-card-item" onclick="jumpToDealsCompound('${esc(p.compound)}','${esc(p.district)}',${p.stats_scope === "2024–2025" ? "true" : "false"})">
          <div class="bk-thumb-box">
            <div class="bk-thumb-placeholder">
              <div class="bk-thumb-ph-dist">${esc(p.district)}</div>
              <div class="bk-thumb-ph-cnt tnum">${p.stats.count}套</div>
              <div class="bk-thumb-ph-sub">参照盘</div>
            </div>
          </div>
          <div class="bk-card-body">
            <div class="bk-card-name">${esc(p.compound)}</div>
            <div class="bk-card-sub">${esc(p.district)} · ${esc(p.sector)} · 点击查逐套明细 ›</div>
            <div class="bk-price-row tnum">
              <div>
                <span class="bk-price-main">${p.stats.total_med}<span class="bk-price-unit-sm">万</span></span>
                <span class="bk-price-sub" style="margin-left:6px;">${p.stats.unit_med}万/㎡</span>
              </div>
              <span class="bk-price-sub">${p.stats.total_min}–${p.stats.total_max}万</span>
            </div>
          </div>
        </article>
      `).join("");
    }

    feedEl.innerHTML = html;

    // On desktop split view, ensure a valid compound is selected on the right
    if (window.innerWidth >= 960 && list.length && !list.some((c) => c.id === STATE.selectedCompId)) {
      STATE.selectedCompId = list[0].id;
      STATE.selectedLayoutId = "all";
      ensureCompoundDeals(STATE.selectedCompId);
      renderCompoundDetail();
    }
    checkOverflow();
  }

  window.loadMoreFeed = function () {
    STATE.feedLimit += 40;
    renderFeedList();
  };

  /* =========================================================
     NAVIGATION: FEED <-> DETAIL (with Android Hardware Back)
     ========================================================= */
  window.openCompound = function (cid, pushHist = true) {
    if (window.innerWidth < 960 && STATE.view === "list") {
      STATE.feedScrollY = window.scrollY;
    }
    STATE.selectedCompId = cid;
    STATE.selectedLayoutId = "all";
    STATE.showLegacyYears = false;
    STATE.showAllCompDeals = false;
    STATE.activeAnchor = "trend";
    STATE.view = "detail";
    document.body.setAttribute("data-view", "detail");
    if (pushHist && window.innerWidth < 960) {
      try { history.pushState({ view: "detail", comp: cid }, "", "#comp=" + encodeURIComponent(cid)); } catch (_) {}
    }
    renderFeedList();
    renderCompoundDetail();
    ensureCompoundDeals(cid);
    if (window.innerWidth < 960) window.scrollTo({ top: 0 });
  };

  window.backToFeed = function (fromPop = false) {
    STATE.view = "list";
    document.body.setAttribute("data-view", "list");
    if (!fromPop && window.location.hash.startsWith("#comp=")) {
      try { history.back(); return; } catch (_) {}
    }
    requestAnimationFrame(() => window.scrollTo({ top: STATE.feedScrollY || 0 }));
    checkOverflow();
  };

  window.goHomeFeed = function () {
    switchTab("explore");
    if (STATE.view === "detail" && window.innerWidth < 960) {
      backToFeed(false);
    }
  };

  window.addEventListener("popstate", () => {
    if (window.innerWidth < 960 && STATE.tab === "explore" && STATE.view === "detail") {
      STATE.view = "list";
      document.body.setAttribute("data-view", "list");
      requestAnimationFrame(() => window.scrollTo({ top: STATE.feedScrollY || 0 }));
      checkOverflow();
    }
  });

  /* =========================================================
     STREAMING FETCH WITH REAL DOWNLOAD PROGRESS BAR
     ========================================================= */
  let topProgHideTimer = null;

  function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 KB";
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function setTopProgress(pct, done = false) {
    const track = document.getElementById("top-progress-track");
    const fill = document.getElementById("top-progress-fill");
    if (!track || !fill) return;
    if (topProgHideTimer) { clearTimeout(topProgHideTimer); topProgHideTimer = null; }
    track.classList.remove("done");
    const clamped = Math.max(4, Math.min(100, Math.round(pct)));
    fill.style.width = clamped + "%";
    if (done || clamped >= 100) {
      topProgHideTimer = setTimeout(() => { track.classList.add("done"); }, 260);
    }
  }

  const DATA_CACHE_NAME = "sz5-permanent-v1";
  const HASH_STORE_KEY = "sz5_data_hashes_v1";

  function getSavedHashes() {
    try { return JSON.parse(localStorage.getItem(HASH_STORE_KEY) || "{}") || {}; } catch (_) { return {}; }
  }

  function saveHash(key, hash) {
    if (!hash) return;
    try {
      const cur = getSavedHashes();
      cur[key] = hash;
      localStorage.setItem(HASH_STORE_KEY, JSON.stringify(cur));
    } catch (_) {}
  }

  function requestPersistentStorage() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
      }
    } catch (_) {}
  }

  async function readDataCache(url) {
    if (!("caches" in window)) return null;
    try {
      const hit = await Promise.race([
        caches.open(DATA_CACHE_NAME).then((c) => c.match(url)),
        new Promise((r) => setTimeout(() => r(null), 1500)),
      ]);
      if (hit && hit.ok) return await hit.json();
    } catch (_) {}
    return null;
  }

  function writeDataCache(url, text) {
    if (!("caches" in window)) return;
    try {
      caches.open(DATA_CACHE_NAME).then((c) => {
        c.put(url, new Response(text, {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        })).catch(() => {});
      }).catch(() => {});
    } catch (_) {}
  }

  async function checkIncrementalUpdates() {
    try {
      const resp = await fetch("./data/version.json?_t=" + Date.now(), { cache: "no-store" });
      if (!resp.ok) return;
      const remote = await resp.json();
      const local = getSavedHashes();
      let updatedAny = false;

      if (remote.core && local.core && remote.core !== local.core) {
        const txt = await xhrTextWithWatchdog("./data/core.json?_v=" + remote.core, remote.sizes?.core || 1600000, null, 1);
        JSON.parse(txt);
        writeDataCache("./data/core.json", txt);
        saveHash("core", remote.core);
        updatedAny = true;
      } else if (remote.core && !local.core) {
        saveHash("core", remote.core);
      }

      if (remote.thumbs && local.thumbs && remote.thumbs !== local.thumbs) {
        const txt = await xhrTextWithWatchdog("./data/thumbs.json?_v=" + remote.thumbs, remote.sizes?.thumbs || 920000, null, 1);
        JSON.parse(txt);
        writeDataCache("./data/thumbs.json", txt);
        saveHash("thumbs", remote.thumbs);
        updatedAny = true;
      } else if (remote.thumbs && !local.thumbs) {
        saveHash("thumbs", remote.thumbs);
      }

      if (remote.deals_all && local.deals_all && remote.deals_all !== local.deals_all) {
        // Invalidate cached deals_all only when its hash genuinely changed
        if ("caches" in window) {
          caches.open(DATA_CACHE_NAME).then((c) => c.delete("./data/deals_all.json")).catch(() => {});
        }
        saveHash("deals_all", "");
      }

      if (updatedAny) {
        const toast = document.getElementById("sw-toast");
        if (toast) {
          const sp = toast.querySelector("span");
          if (sp) sp.textContent = "检测到新月度实盘更新（已后台增量缓存）";
          toast.classList.remove("hidden");
        }
      }
    } catch (_) {}
  }

  function xhrTextWithWatchdog(url, expectedBytes, onProgress, attempt) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const bustUrl = attempt > 1 ? url + (url.includes("?") ? "&" : "?") + "_r=" + Date.now() : url;
      xhr.open("GET", bustUrl, true);
      xhr.timeout = 22000;

      let lastActive = Date.now();
      let lastLoaded = 0;
      let done = false;

      const watchdog = setInterval(() => {
        if (done) return;
        const idleMs = Date.now() - lastActive;
        if (idleMs >= 12000) {
          done = true;
          clearInterval(watchdog);
          try { xhr.abort(); } catch (_) {}
          reject(new Error("STALL_TIMEOUT"));
        }
      }, 2000);

      xhr.onprogress = (e) => {
        if (done) return;
        if (e.loaded > lastLoaded) {
          lastLoaded = e.loaded;
          lastActive = Date.now();
        }
        const total = (e.lengthComputable && e.total > 0) ? Math.max(e.total, e.loaded) : Math.max(expectedBytes || 0, e.loaded);
        const pct = total > 0
          ? Math.min(94, Math.max(12, Math.round((e.loaded / total) * 90 + 6)))
          : Math.min(90, 18 + Math.round(Math.log10(1 + e.loaded / 4096) * 28));
        if (onProgress) {
          onProgress({
            pct,
            loaded: e.loaded,
            total,
            stage: `已加载 ${fmtBytes(e.loaded)}${total ? " / 约 " + fmtBytes(total) : ""}${attempt > 1 ? `（第${attempt}次自动重连）` : ""}`,
          });
        }
      };

      xhr.onload = () => {
        if (done) return;
        done = true;
        clearInterval(watchdog);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(xhr.responseText);
        } else {
          reject(new Error("HTTP " + xhr.status));
        }
      };

      xhr.onerror = () => {
        if (done) return;
        done = true;
        clearInterval(watchdog);
        reject(new Error("NETWORK_ERROR"));
      };

      xhr.ontimeout = () => {
        if (done) return;
        done = true;
        clearInterval(watchdog);
        reject(new Error("REQUEST_TIMEOUT"));
      };

      xhr.send();
    });
  }

  async function fetchJsonWithProgress(url, expectedBytes, onProgress) {
    const emit = (pct, loaded, total, stage) => {
      setTopProgress(pct, pct >= 100);
      if (onProgress) onProgress({ pct: Math.round(pct), loaded, total, stage });
    };

    // 1. Check local persistent Cache Storage first (0ms instant on repeat visits!)
    const cached = await readDataCache(url);
    if (cached) {
      emit(100, expectedBytes, expectedBytes, "已从本地离线缓存秒开");
      return cached;
    }

    emit(10, 0, expectedBytes, "正在连接服务器...");

    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        if (attempt > 1) {
          emit(14, 0, expectedBytes, `检测到网络波动，正在自动重连 (${attempt}/3)...`);
        }
        const text = await xhrTextWithWatchdog(url, expectedBytes, (p) => emit(p.pct, p.loaded, p.total, p.stage), attempt);
        emit(97, text.length, Math.max(text.length, expectedBytes || 0), "正在解析数据...");
        const json = JSON.parse(text);
        writeDataCache(url, text);
        emit(100, text.length, text.length, "加载完成");
        return json;
      } catch (err) {
        lastErr = err;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }
    setTopProgress(100, true);
    throw lastErr || new Error("下载失败");
  }

  /* =========================================================
     DATA FETCHING (LAZY SHARDS)
     ========================================================= */
  async function ensureCompoundDeals(cid) {
    if (!cid || STATE.dealsCache[cid] || STATE.dealsLoadingId === cid) return;
    STATE.dealsLoadingId = cid;
    STATE.dealsLoadPct = 15;
    try {
      const data = await fetchJsonWithProgress(
        `./data/deals/${encodeURIComponent(cid)}.json`,
        16000,
        ({ pct, stage }) => {
          STATE.dealsLoadPct = pct;
          const bar = document.getElementById("comp-deals-prog-bar");
          const pEl = document.getElementById("comp-deals-prog-pct");
          const sEl = document.getElementById("comp-deals-prog-sub");
          if (bar) bar.style.width = pct + "%";
          if (pEl) pEl.textContent = pct + "%";
          if (sEl) sEl.textContent = stage;
        }
      );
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
    STATE.allDealsError = "";
    STATE.allDealsPct = 10;
    STATE.allDealsStage = "正在连接全库明细...";
    try {
      const arr = await fetchJsonWithProgress(
        "./data/deals_all.json",
        3388084,
        ({ pct, stage }) => {
          STATE.allDealsPct = pct;
          STATE.allDealsStage = stage;
          const bar = document.getElementById("all-deals-prog-bar");
          const pEl = document.getElementById("all-deals-prog-pct");
          const sEl = document.getElementById("all-deals-prog-sub");
          if (bar) bar.style.width = pct + "%";
          if (pEl) pEl.textContent = pct + "%";
          if (sEl) sEl.textContent = stage;
        }
      );
      STATE.allDealsCache = Array.isArray(arr) ? arr : [];
    } catch (err) {
      STATE.allDealsError = String(err);
      window.__recordPwaError("Load deals_all.json failed: " + err);
    } finally {
      STATE.allDealsLoading = false;
      if (STATE.tab === "deals") renderDealsTab();
    }
  }

  window.retryAllDeals = function () {
    STATE.allDealsCache = null;
    STATE.allDealsError = "";
    renderDealsTab();
  };

  /* =========================================================
     BEIKE-STYLE COMPOUND DETAIL PAGE & SIP SVG TREND CHART
     ========================================================= */
  window.selectLayout = function (lid, scrollToChart = false) {
    STATE.selectedLayoutId = STATE.selectedLayoutId === lid ? "all" : lid;
    renderCompoundDetail();
    if (scrollToChart) {
      const el = document.getElementById("sec-trend");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  window.resetLayout = function () {
    STATE.selectedLayoutId = "all";
    renderCompoundDetail();
  };

  window.setChartMetric = function (m) {
    STATE.chartMetric = m;
    renderCompoundDetail();
  };

  window.toggleFavCurrent = function () {
    const cid = STATE.selectedCompId;
    if (!cid) return;
    const idx = STATE.favorites.indexOf(cid);
    if (idx >= 0) STATE.favorites.splice(idx, 1);
    else STATE.favorites.push(cid);
    saveFavs();
    renderQuickTags();
    renderFeedList();
    renderCompoundDetail();
  };

  window.scrollToDetailSec = function (secKey) {
    STATE.activeAnchor = secKey;
    document.querySelectorAll(".bk-anchor-btn").forEach((b) => b.classList.toggle("active", b.dataset.sec === secKey));
    const target = document.getElementById("sec-" + secKey);
    if (target) {
      const y = target.getBoundingClientRect().top + window.scrollY - 102;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  };

  window.STATE_toggleAllCompDeals = function () {
    STATE.showAllCompDeals = !STATE.showAllCompDeals;
    renderCompoundDetail();
  };

  window.toggleLegacyYears = function () {
    STATE.showLegacyYears = !STATE.showLegacyYears;
    renderCompoundDetail();
  };

  function getEffectiveDeals(comp, deals) {
    if (!comp || comp.stats_scope === "2024–2025" || STATE.showLegacyYears) return deals;
    const rec = deals.filter((d) => String(d.date || "") >= "2026-01-01");
    return rec.length ? rec : deals;
  }

  function computeLiveStats(deals) {
    if (!deals || !deals.length) return { count: 0 };
    const units = deals.map((d) => Number(d.unit)).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
    const totals = deals.map((d) => Number(d.total)).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
    const med = (arr) => arr.length % 2 ? arr[(arr.length - 1) / 2] : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2;
    return {
      count: deals.length,
      unit_min: Number(units[0].toFixed(2)),
      unit_med: Number(med(units).toFixed(2)),
      unit_max: Number(units[units.length - 1].toFixed(2)),
      total_min: Number(totals[0].toFixed(1)),
      total_med: Number(med(totals).toFixed(1)),
      total_max: Number(totals[totals.length - 1].toFixed(1)),
    };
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

      if (!pts.length && STATE.dealsLoadingId === comp.id && metric === "unit" && !STATE.showLegacyYears && l.stats?.monthly?.length) {
        pts = l.stats.monthly.map((m) => ({ ym: m.ym, ms: parseDateMs(m.ym + "-15"), val: m.med, n: m.n }));
        pts.forEach((pt) => allPoints.push({ d: { date: pt.ym + "-15", area: "—", total: "—", unit: pt.val, floor: "月均", source: "" }, color, layoutName: l.name, val: pt.val }));
      }

      if (pts.length) seriesList.push({ layout: l, color, pts });
    });

    if (!allPoints.length) {
      if (STATE.dealsLoadingId === comp.id || !STATE.dealsCache[comp.id]) {
        const p = STATE.dealsLoadPct || 18;
        return `
          <div class="bk-loading-box" style="margin:4px 0;">
            <div class="bk-load-head">
              <span class="fw-600 text-xs">正在加载「${esc(comp.name)}」逐套实盘走势...</span>
              <span class="fw-700 text-xs tnum" style="color:var(--primary);" id="comp-deals-prog-pct">${p}%</span>
            </div>
            <div class="bk-prog-track"><div class="bk-prog-fill" id="comp-deals-prog-bar" style="width:${p}%;"></div></div>
            <div class="bk-load-sub tnum" id="comp-deals-prog-sub">拉取该小区历史成交中...</div>
          </div>
        `;
      }
      const selLyObj = isSingle ? targetLayouts[0] : null;
      if (selLyObj && selLyObj.legacy_stats && !STATE.showLegacyYears && STATE.dealsCache[comp.id]) {
        return `
          <div class="chart-readout" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span>该户型 2026 年暂无成交（24–25 年曾有 ${selLyObj.legacy_stats.count} 套 · 中位 ${selLyObj.legacy_stats.total_med} 万）</span>
            <button class="link-btn" type="button" onclick="toggleLegacyYears()">查看24–25历史样本 ›</button>
          </div>
        `;
      }
      return `<div class="chart-readout"><span>该户型暂无带日期的实盘样本，请切换其他户型查看。</span></div>`;
    }

    const isMobile = window.innerWidth < 640;
    const W = isMobile ? 380 : 760;
    const H = isMobile ? 212 : 272;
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

    // Interquartile P25-P75 mainstream deal band shading
    let p25BandSvg = "";
    if (allPoints.length >= 4) {
      const sortedVals = allPoints.map((p) => Number(p.val)).sort((a, b) => a - b);
      const qVal = (q) => {
        const pos = (sortedVals.length - 1) * q;
        const lo = Math.floor(pos), hi = Math.min(sortedVals.length - 1, lo + 1);
        return sortedVals[lo] * (1 - (pos - lo)) + sortedVals[hi] * (pos - lo);
      };
      const v25 = qVal(0.25), v75 = qVal(0.75);
      if (v75 - v25 > (metric === "unit" ? 0.04 : 3)) {
        const yTop = mapY(v75), yBot = mapY(v25);
        const bh = Math.max(4, yBot - yTop);
        const lblBand = metric === "unit"
          ? `主力带 ${v25.toFixed(2)}–${v75.toFixed(2)}w`
          : `主力带 ${Math.round(v25)}–${Math.round(v75)}万`;
        p25BandSvg = `
          <rect x="${padL}" y="${yTop.toFixed(1)}" width="${plotW}" height="${bh.toFixed(1)}" fill="var(--primary)" fill-opacity="0.065" rx="3"/>
          <text x="${W - padR - 4}" y="${Math.max(padT + 10, yTop + 11).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--primary)" opacity="0.78">${lblBand}</text>
        `;
      }
    }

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
      return `<path d="${dPath}" fill="none" stroke="${s.color}" stroke-width="${isSingle ? 2.6 : 2.1}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }).join("");

    const medianDotsSvg = seriesList.map((s) =>
      s.pts.map((pt) => {
        const cx = mapX(pt.ms).toFixed(1), cy = mapY(pt.val).toFixed(1);
        const tip = `${shortLayoutLabel(s.layout)} · ${pt.ym}中位 ${pt.val}${metric === "unit" ? "w/㎡" : "万"} (${pt.n}套)`;
        const safeTip = esc(tip).replace(/'/g, "&#39;");
        return `<circle cx="${cx}" cy="${cy}" r="${isSingle ? 4.5 : 3.6}" fill="${s.color}" stroke="var(--card)" stroke-width="1.5"
          onclick="showChartPoint('${safeTip}')" onmousemove="showChartPoint('${safeTip}')" style="cursor:pointer;"/>`;
      }).join("")
    ).join("");

    const scatterSvg = allPoints.map((p) => {
      const cx = mapX(parseDateMs(p.d.date)).toFixed(1);
      const cy = mapY(p.val).toFixed(1);
      const tip = `${p.d.date} · ${p.d.area}㎡ · ${p.d.total}万 (${p.d.unit}w/㎡)${p.d.floor ? " · " + p.d.floor : ""}`;
      const safeTip = esc(tip).replace(/'/g, "&#39;");
      const r = isSingle ? 4.5 : 3.2;
      const op = isSingle ? "0.86" : "0.44";
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${p.color}" style="opacity:${op};cursor:pointer;"
        onclick="showChartPoint('${safeTip}')" onmousemove="showChartPoint('${safeTip}')"/>`;
    }).join("");

    const latestPoint = allPoints.slice().sort((a, b) => String(b.d.date).localeCompare(String(a.d.date)))[0];
    const defaultReadout = latestPoint && latestPoint.d.total !== "—"
      ? `最新成交 ${latestPoint.d.date} · ${latestPoint.d.area}㎡ · ${latestPoint.d.total}万 (${latestPoint.d.unit}w/㎡) · 点圆点切换`
      : "点击图中任意圆点查看该笔真实成交";

    return `
      <div class="chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="${esc(comp.name)}分户型成交走势图">
          <text x="4" y="12" font-size="11" fill="var(--muted)">${metric === "unit" ? "万/㎡" : "总价(万)"}</text>
          ${p25BandSvg}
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

  /* =========================================================
     V10 SUZHOU 2026 MORTGAGE, DEED-TAX & RENT-OFFSET CALCULATOR
     ========================================================= */
  function monthlyPmt(principalYuan, annualPct, years) {
    if (!principalYuan || principalYuan <= 0) return 0;
    const n = years * 12;
    const r = (annualPct / 100) / 12;
    if (r <= 0) return principalYuan / n;
    const pow = Math.pow(1 + r, n);
    return (principalYuan * r * pow) / (pow - 1);
  }

  function renderCalcSection(comp, selLayout, activeSt) {
    const sp = comp.specs || {};
    const bindKey = comp.id + ":" + (selLayout ? selLayout.id : "all");
    if (STATE.calc.boundKey !== bindKey) {
      STATE.calc.boundKey = bindKey;
      STATE.calc.customPrice = null;
      STATE.calc.customArea = null;
    }
    const basePrice = Number(activeSt.total_med || comp.stats?.total_med || 300);
    const baseArea = Number((selLayout && selLayout.stats?.area_med) || sp.rep_area || 115);
    const priceWan = STATE.calc.customPrice != null ? STATE.calc.customPrice : basePrice;
    const areaSqm = STATE.calc.customArea != null ? STATE.calc.customArea : baseArea;

    const isFirst = STATE.calc.homeType === "first";
    const dpRatio = STATE.calc.dpRatio;
    const years = STATE.calc.years;
    const loanType = STATE.calc.loanType;

    // Verified 2026 Suzhou Deed-Tax Policy: <=140m2 unified 1.0% for 1st & 2nd home! >140m2: 1.5% (1st) / 2.0% (2nd)
    const taxPct = areaSqm <= 140 ? 1.0 : (isFirst ? 1.5 : 2.0);
    const taxWan = Number((priceWan * (taxPct / 100)).toFixed(2));
    const agencyWan = Number((priceWan * 0.01).toFixed(2));
    const rawDpWan = priceWan * (dpRatio / 100);
    let loanTotalWan = Math.max(0, priceWan - rawDpWan);

    const gjjRate = isFirst ? 2.6 : 3.075;
    const comRate = 3.0;
    const gjjCap = 150; // Suzhou family provident fund max quota 150w

    let gjjWan = 0, comWan = 0, dpWan = rawDpWan, loanNote = "";
    if (loanType === "combo") {
      gjjWan = Math.min(gjjCap, loanTotalWan);
      comWan = Math.max(0, loanTotalWan - gjjWan);
      loanNote = comWan > 0
        ? `公积金${gjjWan.toFixed(0)}万(${gjjRate}%) + 商贷${comWan.toFixed(0)}万(${comRate}%)`
        : `纯享公积金${gjjWan.toFixed(0)}万(${gjjRate}%)`;
    } else if (loanType === "gjj") {
      gjjWan = Math.min(gjjCap, loanTotalWan);
      if (loanTotalWan > gjjCap) {
        dpWan = priceWan - gjjCap;
        loanTotalWan = gjjCap;
        loanNote = `公积金封顶150万(${gjjRate}%) · 超额已计入首付`;
      } else {
        loanNote = `纯公积金${gjjWan.toFixed(0)}万(${gjjRate}%)`;
      }
    } else {
      comWan = loanTotalWan;
      loanNote = `纯商贷${comWan.toFixed(0)}万(${comRate}%)`;
    }

    const pmtGjj = monthlyPmt(gjjWan * 10000, gjjRate, years);
    const pmtCom = monthlyPmt(comWan * 10000, comRate, years);
    const pmtTotal = Math.round(pmtGjj + pmtCom);
    const cashLandingWan = Number((dpWan + taxWan + agencyWan).toFixed(1));

    const compMed = Number(comp.stats?.total_med || priceWan || 300);
    const baseRent = Number(sp.rent_monthly_mid || 3800);
    const estRent = Math.max(1200, Math.round((baseRent * (priceWan / Math.max(60, compMed))) / 100) * 100);
    const offsetPct = pmtTotal > 0 ? Math.min(100, Math.round((estRent / pmtTotal) * 100)) : 0;
    const netOutPocket = Math.max(0, pmtTotal - estRent);
    const isCustom = STATE.calc.customPrice != null || STATE.calc.customArea != null;

    return `
      <section class="card" id="sec-calc" style="display:flex;flex-direction:column;gap:10px;">
        <div class="card-head-row">
          <h3 class="section-title">苏州2026买房首付 · 契税 · 月供测算</h3>
          ${isCustom ? `<button class="link-btn" type="button" onclick="resetCalcCustom()">恢复实盘中位价</button>` : `<span class="text-xs muted-text">${selLayout ? "已联动所选户型" : "已联动本盘中位价"}</span>`}
        </div>

        <div class="calc-hero-box tnum">
          <div>
            <div class="calc-kpi-val price">${cashLandingWan}<span class="bk-m-unit">万</span></div>
            <div class="calc-kpi-sub">落地总现金门槛<br/>首付${dpWan.toFixed(1)}+税费${(taxWan + agencyWan).toFixed(1)}w</div>
          </div>
          <div>
            <div class="calc-kpi-val blue">¥${pmtTotal.toLocaleString()}</div>
            <div class="calc-kpi-sub">每月等额本息(${years}年)<br/>贷款总额 ${loanTotalWan.toFixed(0)}万</div>
          </div>
          <div>
            <div class="calc-kpi-val green">抵${offsetPct}%</div>
            <div class="calc-kpi-sub">参考月租 ¥${estRent}<br/>以租养贷净付 ¥${netOutPocket}</div>
          </div>
        </div>

        <div class="calc-breakdown tnum">
          <span>📋 <strong>${esc(loanNote)}</strong></span>
          <span>·</span>
          <span>契税 <strong>${taxWan}万</strong> (${areaSqm <= 140 ? `≤140㎡苏州新政统一${taxPct}%` : `>140㎡${isFirst ? "首套1.5%" : "二套2.0%"}`})</span>
          <span>·</span>
          <span>预估中介费1% <strong>${agencyWan}万</strong></span>
        </div>

        <div class="calc-input-pair tnum">
          <label class="calc-num-box">
            <span class="muted-text">测算总价</span>
            <span style="display:flex;align-items:center;gap:2px;">
              <input type="number" step="5" min="20" max="5000" class="calc-num-inp" value="${priceWan}" onchange="setCalcInput('price', this.value)" />
              <span class="text-xs fw-600">万</span>
            </span>
          </label>
          <label class="calc-num-box">
            <span class="muted-text">测算面积</span>
            <span style="display:flex;align-items:center;gap:2px;">
              <input type="number" step="1" min="20" max="600" class="calc-num-inp" value="${areaSqm}" onchange="setCalcInput('area', this.value)" />
              <span class="text-xs fw-600">㎡</span>
            </span>
          </label>
        </div>

        <div class="calc-ctrl-grid">
          <div class="calc-ctrl-row">
            <span class="calc-ctrl-lbl">套数/年限</span>
            <div class="calc-pill-group">
              <button class="calc-pill ${isFirst ? "active" : ""}" type="button" onclick="setCalcOpt('homeType','first')">首套(按区认房)</button>
              <button class="calc-pill ${!isFirst ? "active" : ""}" type="button" onclick="setCalcOpt('homeType','second')">二套</button>
              <button class="calc-pill ${years === 30 ? "active" : ""}" type="button" onclick="setCalcOpt('years',30)">30年</button>
              <button class="calc-pill ${years === 20 ? "active" : ""}" type="button" onclick="setCalcOpt('years',20)">20年</button>
            </div>
          </div>
          <div class="calc-ctrl-row">
            <span class="calc-ctrl-lbl">首付比例</span>
            <div class="calc-pill-group">
              ${[[15, "15%(最低)"], [20, "20%"], [30, "30%"], [50, "50%"]].map(([v, lbl]) =>
                `<button class="calc-pill ${dpRatio === v ? "active" : ""}" type="button" onclick="setCalcOpt('dpRatio',${v})">${lbl}</button>`
              ).join("")}
            </div>
          </div>
          <div class="calc-ctrl-row">
            <span class="calc-ctrl-lbl">贷款组合</span>
            <div class="calc-pill-group">
              <button class="calc-pill ${loanType === "combo" ? "active" : ""}" type="button" onclick="setCalcOpt('loanType','combo')">家庭组合贷(荐)</button>
              <button class="calc-pill ${loanType === "com" ? "active" : ""}" type="button" onclick="setCalcOpt('loanType','com')">纯商贷3.0%</button>
              <button class="calc-pill ${loanType === "gjj" ? "active" : ""}" type="button" onclick="setCalcOpt('loanType','gjj')">纯公积金2.6%</button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  window.setCalcOpt = function (key, val) {
    STATE.calc[key] = val;
    renderCompoundDetail();
  };

  window.setCalcInput = function (kind, rawVal) {
    const v = Number(rawVal);
    if (!Number.isFinite(v) || v <= 10) return;
    if (kind === "price") STATE.calc.customPrice = Math.round(v * 10) / 10;
    if (kind === "area") STATE.calc.customArea = Math.round(v * 10) / 10;
    renderCompoundDetail();
  };

  window.resetCalcCustom = function () {
    STATE.calc.customPrice = null;
    STATE.calc.customArea = null;
    renderCompoundDetail();
  };

  /* =========================================================
     V10 COMPOUND SIDE-BY-SIDE PK DRAWER & MATRIX MODAL
     ========================================================= */
  function renderPkFloatBar() {
    const bar = document.getElementById("pk-float-bar");
    if (!bar || !STATE.core) return;
    const validIds = STATE.compareIds.filter((id) => STATE.core.compounds.some((c) => c.id === id));
    if (validIds.length !== STATE.compareIds.length) {
      STATE.compareIds = validIds;
      saveCompare();
    }
    if (!validIds.length) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const chips = validIds.map((id) => {
      const c = STATE.core.compounds.find((x) => x.id === id);
      return `<span class="pk-chip">${esc(c.name)}<button type="button" onclick="toggleCompare('${esc(id)}', event)" aria-label="移除">×</button></span>`;
    }).join("");
    bar.innerHTML = `
      <div class="pk-float-chips">${chips}</div>
      <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
        <button class="bk-btn-sm bk-btn-primary" type="button" onclick="openPkModal()">PK对比(${validIds.length}/4)</button>
      </div>
    `;
  }

  window.toggleCompare = function (cid, ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    const idx = STATE.compareIds.indexOf(cid);
    if (idx >= 0) {
      STATE.compareIds.splice(idx, 1);
    } else {
      if (STATE.compareIds.length >= 4) STATE.compareIds.shift();
      STATE.compareIds.push(cid);
    }
    saveCompare();
    renderPkFloatBar();
    document.querySelectorAll(`[data-pk-id="${cid}"]`).forEach((btn) => {
      const on = STATE.compareIds.includes(cid);
      btn.classList.toggle("active", on);
      btn.textContent = on ? "✓已加" : "+对比";
    });
  };

  window.clearCompareAll = function () {
    STATE.compareIds = [];
    saveCompare();
    renderPkFloatBar();
    window.closePkModal();
    if (STATE.tab === "explore") {
      renderFeedList();
      if (STATE.view === "detail" || window.innerWidth >= 960) renderCompoundDetail();
    } else if (STATE.tab === "matrix") {
      renderMatrix();
    }
  };

  window.openPkModal = function () {
    if (!STATE.core) return;
    const comps = STATE.compareIds.map((id) => STATE.core.compounds.find((c) => c.id === id)).filter(Boolean);
    if (!comps.length) return;
    const rows = [
      ["区域板块", (c) => `${esc(c.district)} · ${esc(c.sector)}`],
      ["2026中位总价", (c) => `<strong style="color:var(--price);font-size:14px;">${c.stats?.total_med ?? "—"}万</strong>`],
      ["主力成交带", (c) => c.specs?.p25_total ? `${c.specs.p25_total}–${c.specs.p75_total}万` : `${c.stats?.total_min}–${c.stats?.total_max}万`],
      ["单价与定位", (c) => `<strong>${c.stats?.unit_med ?? "—"}w/㎡</strong><div class="muted-text text-xs">${esc(c.specs?.sector_label || "")}</div>`],
      ["年内走势", (c) => `<span class="bk-tag ${c.specs?.trend_dir === "up" ? "bk-tag-up" : (c.specs?.trend_dir === "down" ? "bk-tag-down" : "bk-tag-flat")}">${esc(c.specs?.trend_label || "样本平稳")}</span>`],
      ["成交与流通", (c) => `${c.stats?.count || 0}套 · ${esc(c.specs?.liquidity_label || "")}`],
      ["学区与梯队", (c) => `<strong style="color:var(--green);">${esc(c.dossier?.school_tier || c.school)}</strong>`],
      ["地铁与通勤", (c) => esc(c.specs?.metro || "—")],
      ["房龄与形态", (c) => `${esc(c.specs?.built_year || c.built)} · ${esc(c.specs?.plot_ratio || "")} ${esc(c.specs?.building_form || "")}`],
      ["车位与物业", (c) => `${esc(c.specs?.parking || "—")}<div class="muted-text text-xs">${esc(c.specs?.pm_fee || c.pm || "")}</div>`],
      ["月租与租售比", (c) => esc(c.specs?.rent_ref || "—")],
      ["双卫与避坑", (c) => `${c.dual_bath_ok ? `<span class="bk-tag bk-tag-green">✓ 双卫独卫</span>` : `<span class="bk-tag">混合/单卫主</span>`}<div class="text-xs" style="margin-top:4px;color:var(--amber);">${esc((c.dossier?.risk_flags || []).join(" · ") || "常规楼层比价")}</div>`],
    ];
    const body = document.getElementById("pk-modal-body");
    body.innerHTML = `
      <table class="pk-table tnum">
        <thead>
          <tr>
            <th>对比维度</th>
            ${comps.map((c) => `
              <th>
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:4px;">
                  <button class="link-btn" style="font-size:13.5px;font-weight:800;text-align:left;" type="button" onclick="closePkModal();openCompound('${esc(c.id)}')">${esc(c.name)} ›</button>
                  <button class="bk-btn-sm" style="min-height:22px;padding:1px 6px;font-size:11px;" type="button" onclick="removeInPkModal('${esc(c.id)}')">移除</button>
                </div>
              </th>
            `).join("")}
          </tr>
        </thead>
        <tbody>
          ${rows.map(([label, fn]) => `
            <tr>
              <td>${esc(label)}</td>
              ${comps.map((c) => `<td>${fn(c)}</td>`).join("")}
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    document.getElementById("pk-modal").classList.add("open");
  };

  window.removeInPkModal = function (cid) {
    window.toggleCompare(cid);
    if (!STATE.compareIds.length) window.closePkModal();
    else window.openPkModal();
  };

  window.closePkModal = function () {
    const m = document.getElementById("pk-modal");
    if (m) m.classList.remove("open");
  };

  function renderCompoundDetail() {
    const comp = STATE.core.compounds.find((c) => c.id === STATE.selectedCompId) || STATE.core.compounds[0];
    if (!comp) return;
    STATE.selectedCompId = comp.id;

    const rawDeals = STATE.dealsCache[comp.id] || [];
    const compDeals = getEffectiveDeals(comp, rawDeals);
    const legacyCount = comp.stats_scope === "2026"
      ? (rawDeals.length ? rawDeals.filter((d) => String(d.date || "") < "2026-01-01").length : (comp.legacy_count || 0))
      : 0;
    const selLid = STATE.selectedLayoutId;
    const selLayout = selLid === "all" ? null : comp.layouts.find((l) => l.id === selLid);
    const liveLayoutStatsMap = {};
    if (STATE.showLegacyYears && rawDeals.length) {
      comp.layouts.forEach((l) => {
        liveLayoutStatsMap[l.id] = computeLiveStats(rawDeals.filter((d) => d.layout_id === l.id));
      });
    }
    const dispCompStats = (STATE.showLegacyYears && rawDeals.length) ? computeLiveStats(rawDeals) : (comp.stats || {});
    const getLayoutStats = (l) => (STATE.showLegacyYears && rawDeals.length ? (liveLayoutStatsMap[l.id] || { count: 0 }) : (l.stats || {}));
    const activeSt = selLayout ? getLayoutStats(selLayout) : dispCompStats;
    const isFav = STATE.favorites.includes(comp.id);
    const isPk = STATE.compareIds.includes(comp.id);
    const sp = comp.specs || {};

    const shownDeals = selLayout ? compDeals.filter((d) => d.layout_id === selLayout.id) : compDeals;
    const visibleDeals = STATE.showAllCompDeals ? shownDeals : shownDeals.slice(0, 8);
    const layoutNameMap = {};
    comp.layouts.forEach((l) => { layoutNameMap[l.id] = shortLayoutLabel(l); });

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
        全部(${dispCompStats.count || 0})
      </button>
      ${comp.layouts.map((l, idx) => {
        const col = CHART_COLORS[idx % CHART_COLORS.length];
        const act = selLid === l.id;
        const lst = getLayoutStats(l);
        return `
          <button class="pill-btn ${act ? "active" : ""}" type="button" onclick="selectLayout('${esc(l.id)}')">
            <span class="dot-swatch" style="background:${col};${act ? "border:1px solid #fff;" : ""}"></span>
            <span>${esc(shortLayoutLabel(l))}</span>
            <span style="opacity:0.78;">(${lst.count || 0})</span>
          </button>
        `;
      }).join("")}
    `;

    const rd = comp.review_detail;

    document.getElementById("comp-detail").innerHTML = `
      <!-- Mobile Beike Top Back Bar -->
      <div class="bk-detail-topbar">
        <button class="bk-back-btn" type="button" onclick="backToFeed()">‹ 返回列表</button>
        <div class="bk-detail-nav-title">${esc(comp.name)}</div>
        <div style="display:flex;align-items:center;gap:5px;">
          <button class="bk-pk-mini ${isPk ? "active" : ""}" type="button" data-pk-id="${esc(comp.id)}" onclick="toggleCompare('${esc(comp.id)}', event)">${isPk ? "✓已加PK" : "+对比"}</button>
          <button class="icon-btn" type="button" onclick="toggleFavCurrent()" aria-label="收藏小区">${isFav ? "★" : "☆"}</button>
        </div>
      </div>

      <!-- Optional Photo / Floorplan Cover Strip (Beike Album) -->
      ${imgs.length ? `
        <div class="bk-photo-strip">
          ${imgs.map((im, idx) => `
            <div class="bk-photo-card" onclick="openLightbox(${idx})">
              <img src="${resolveThumb(im.file)}" alt="${esc(im.caption)}" />
              <div class="bk-photo-cap">${esc(im.caption)} (${idx + 1}/${imgs.length})</div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      <!-- Beike Hero Price & Spec Card -->
      <section class="card">
        <div class="row-top">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="bk-tag bk-tag-blue">${esc(comp.district)} · ${esc(comp.sector)}</span>
              ${comp.dual_bath_ok ? `<span class="bk-tag bk-tag-green">✓ 双卫含主卧独卫</span>` : ""}
              ${sp.age_tag ? `<span class="bk-tag">${esc(sp.age_tag)}</span>` : ""}
            </div>
            <h2 class="bk-hero-title">${esc(comp.name)}</h2>
          </div>
          <div class="desktop-only" style="display:flex;align-items:center;gap:6px;">
            <button class="bk-pk-mini ${isPk ? "active" : ""}" style="height:32px;padding:0 10px;font-size:12px;" type="button" data-pk-id="${esc(comp.id)}" onclick="toggleCompare('${esc(comp.id)}', event)">${isPk ? "✓ 已加入PK" : "+ 加入PK对比"}</button>
            <button class="icon-btn" type="button" onclick="toggleFavCurrent()" aria-label="收藏小区">${isFav ? "★" : "☆"}</button>
          </div>
        </div>

        <div class="text-xs muted-text" style="margin-top:5px;">🎓 ${esc(comp.dossier?.school_tier || comp.school)}</div>

        <div class="bk-hero-metrics tnum">
          <div>
            <div class="bk-m-val bk-m-val-price">${activeSt.count ? activeSt.total_med : "—"}<span class="bk-m-unit">万</span></div>
            <div class="bk-m-lbl">中位总价 · ${activeSt.count ? `${activeSt.total_min}–${activeSt.total_max}w` : "—"}</div>
          </div>
          <div>
            <div class="bk-m-val">${activeSt.count ? activeSt.unit_med : "—"}<span class="bk-m-unit">万/㎡</span></div>
            <div class="bk-m-lbl">中位单价 · ${activeSt.count ? `${activeSt.unit_min}–${activeSt.unit_max}w` : "—"}</div>
          </div>
          <div>
            <div class="bk-m-val bk-m-val-blue">${activeSt.count || 0}<span class="bk-m-unit">套</span></div>
            <div class="bk-m-lbl">${selLayout ? (STATE.showLegacyYears ? "当前户型全部实盘" : "当前户型26年实盘") : (comp.stats_scope === "2024–2025" ? "24–25历史样本" : (STATE.showLegacyYears ? "近三年全部实盘" : "2026年真实成交"))}</div>
          </div>
        </div>

        ${sp.built_year ? `
          <div class="bk-signal-strip tnum">
            <div class="bk-signal-box">
              <div class="bk-sig-lbl">🎯 主力成交区间(P25–P75)</div>
              <div class="bk-sig-val blue">${(selLayout && selLayout.stats?.p25_total) ? `${selLayout.stats.p25_total}–${selLayout.stats.p75_total}万` : `${sp.p25_total}–${sp.p75_total}万`}</div>
            </div>
            <div class="bk-signal-box">
              <div class="bk-sig-lbl">📈 2026年内走势</div>
              <div class="bk-sig-val ${sp.trend_dir === "up" ? "up" : (sp.trend_dir === "down" ? "down" : "")}">${esc(sp.trend_label)}</div>
            </div>
            <div class="bk-signal-box">
              <div class="bk-sig-lbl">📍 板块单价坐标</div>
              <div class="bk-sig-val">${esc(sp.sector_label)}</div>
            </div>
            <div class="bk-signal-box">
              <div class="bk-sig-lbl">🔥 流动性与换手</div>
              <div class="bk-sig-val">${esc(sp.liquidity_label)}</div>
            </div>
          </div>

          <div class="bk-spec-grid tnum">
            <div class="bk-spec-cell"><span class="bk-spec-k">🏗️ 交付与房龄</span><span class="bk-spec-v">${esc(sp.built_year)}</span></div>
            <div class="bk-spec-cell"><span class="bk-spec-k">📐 容积率/形态</span><span class="bk-spec-v">${esc(sp.plot_ratio)} · ${esc(sp.building_form)}</span></div>
            <div class="bk-spec-cell"><span class="bk-spec-k">🅿️ 车位配比</span><span class="bk-spec-v">${esc(sp.parking)}</span></div>
            <div class="bk-spec-cell"><span class="bk-spec-k">🚇 最近轨交</span><span class="bk-spec-v">${esc(sp.metro)}</span></div>
            <div class="bk-spec-cell"><span class="bk-spec-k">💰 租金与租售比</span><span class="bk-spec-v">${esc(sp.rent_ref)}</span></div>
            <div class="bk-spec-cell"><span class="bk-spec-k">🛡️ 物业与费率</span><span class="bk-spec-v">${esc(sp.pm_fee)}</span></div>
          </div>
        ` : ""}

        ${selLayout ? `
          <div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:8px;background:var(--primary-soft);">
            <span class="text-xs fw-600" style="color:var(--primary);">已锁定单看：${esc(selLayout.name)}</span>
            <button class="bk-btn-sm" type="button" onclick="resetLayout()">看全部户型 ×</button>
          </div>
        ` : ""}
      </section>

      <!-- Quick Jump Anchors (5 Buyer Sections!) -->
      <div class="bk-sec-anchors">
        <button class="bk-anchor-btn ${STATE.activeAnchor === "trend" ? "active" : ""}" data-sec="trend" type="button" onclick="scrollToDetailSec('trend')">走势</button>
        <button class="bk-anchor-btn ${STATE.activeAnchor === "layouts" ? "active" : ""}" data-sec="layouts" type="button" onclick="scrollToDetailSec('layouts')">户型(${comp.layouts.length})</button>
        <button class="bk-anchor-btn ${STATE.activeAnchor === "calc" ? "active" : ""}" data-sec="calc" type="button" onclick="scrollToDetailSec('calc')">算首付</button>
        <button class="bk-anchor-btn ${STATE.activeAnchor === "deals" ? "active" : ""}" data-sec="deals" type="button" onclick="scrollToDetailSec('deals')">成交(${shownDeals.length || comp.stats?.count || 0})</button>
        <button class="bk-anchor-btn ${STATE.activeAnchor === "review" ? "active" : ""}" data-sec="review" type="button" onclick="scrollToDetailSec('review')">9维档案</button>
      </div>

      <!-- SECTION 1: Price Trend Chart -->
      <section class="card" id="sec-trend" style="display:flex;flex-direction:column;gap:8px;">
        <div class="card-head-row">
          <h3 class="section-title">分户型实盘走势</h3>
          <div class="seg-control">
            <button class="seg-btn ${STATE.chartMetric === "total" ? "active" : ""}" type="button" onclick="setChartMetric('total')">总价(万)</button>
            <button class="seg-btn ${STATE.chartMetric === "unit" ? "active" : ""}" type="button" onclick="setChartMetric('unit')">单价(万/㎡)</button>
          </div>
        </div>
        <div class="chip-scroll">${chipBarHtml}</div>
        ${buildTrendChartSVG(comp, compDeals)}
        ${legacyCount > 0 ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--muted);padding-top:2px;">
            <span>${STATE.showLegacyYears ? `当前已含 24–25 年早年零星样本（+${legacyCount}套）` : `已专注 2026 近期实盘（未将 24–25 零星 ${legacyCount} 套计入统计与走势）`}</span>
            <button class="link-btn" style="font-size:11px;" type="button" onclick="toggleLegacyYears()">${STATE.showLegacyYears ? "仅看2026主流" : "含24–25年对比"}</button>
          </div>
        ` : ""}
      </section>

      <!-- SECTION 2: Floorplan Cards (Beike Style) -->
      <section class="card" id="sec-layouts" style="display:flex;flex-direction:column;gap:10px;">
        <div class="card-head-row">
          <h3 class="section-title">主力户型与成交对比</h3>
          <span class="text-xs muted-text">点击户型可联动上方走势图</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${comp.layouts.map((l, i) => {
            const lst = getLayoutStats(l);
            const col = CHART_COLORS[i % CHART_COLORS.length];
            const isActive = l.id === selLid;
            return `
              <div class="bk-layout-card ${isActive ? "active" : ""}" onclick="selectLayout('${esc(l.id)}', true)">
                <div class="bk-ly-thumb" style="position:relative;" ${l.img ? `onclick="event.stopPropagation();openLightboxByFile('${esc(l.img)}')"` : ""}>
                  ${l.img
                    ? `<img src="${resolveThumb(l.img)}" alt="${esc(l.name)}" /><span style="position:absolute;right:2px;bottom:2px;background:rgba(48,114,246,0.88);color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">户型图</span>`
                    : `<span class="dot-swatch" style="background:${col};width:10px;height:10px;margin-bottom:3px;"></span>
                       <span class="text-xs fw-700 tnum">${esc(shortLayoutLabel(l))}</span>
                       <span style="font-size:10px;color:var(--muted);">${lst.count || 0}套</span>
                       <span style="font-size:9px;color:var(--muted);opacity:0.75;">暂缺户型图</span>`
                  }
                </div>
                <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;">
                  <div class="row-top">
                    <div class="row-left">
                      <span class="dot-swatch" style="background:${col};"></span>
                      <span class="fw-700 text-sm">${esc(l.name)}</span>
                    </div>
                    <span class="fw-700 tnum" style="color:var(--price);font-size:15px;white-space:nowrap;">${lst.count ? lst.total_med + "万" : "—"}</span>
                  </div>
                  <div class="row-top text-xs muted-text tnum">
                    <span>${esc(l.rooms)} · ${esc(l.area_range)}</span>
                    <span>${lst.count || 0}套 · ${lst.count ? `${lst.unit_med}w/㎡ (${lst.total_min}–${lst.total_max}w)` : "暂无"}</span>
                  </div>
                  <div class="inline-note"><span class="dot-swatch dot-pro"></span><span>${fmt(l.pros)}</span></div>
                  <div class="inline-note"><span class="dot-swatch dot-con"></span><span>${fmt(l.cons)}</span></div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </section>

      <!-- SECTION 2.5: Suzhou 2026 Mortgage, Deed-Tax & Rent-Offset Calculator -->
      ${renderCalcSection(comp, selLayout, activeSt)}

      <!-- SECTION 3: Historical Closed Deals (Beike Style) -->
      <section class="card" id="sec-deals" style="display:flex;flex-direction:column;gap:8px;">
        <div class="card-head-row">
          <h3 class="section-title tnum">真实历史成交（${shownDeals.length}套）</h3>
          ${selLayout ? `<button class="link-btn" type="button" onclick="resetLayout()">看全盘成交</button>` : `<span class="text-xs muted-text">按最新成交排序</span>`}
        </div>
        ${!compDeals.length ? `<div class="muted-text text-xs" style="padding:8px 0;">${STATE.dealsLoadingId === comp.id ? "正在加载逐套实盘记录..." : "暂无逐套明细"}</div>` : `
          <div class="list-stack">
            ${visibleDeals.map((d) => `
              <div class="hairline-row tnum">
                <div class="row-top">
                  <div class="row-left">
                    <span class="fw-700 text-sm">${d.area}㎡</span>
                    <span class="bk-tag">${esc(d.layout_text || layoutNameMap[d.layout_id] || "标准户型")}</span>
                    ${d.sub ? `<span class="text-xs muted-text">${esc(d.sub)}</span>` : ""}
                  </div>
                  <div style="text-align:right;white-space:nowrap;">
                    <span class="fw-700" style="color:var(--price);font-size:15px;">${d.total}万</span>
                    <span class="text-xs muted-text" style="margin-left:4px;">${d.unit}w/㎡</span>
                  </div>
                </div>
                <div class="row-top text-xs muted-text">
                  <span>成交日期 ${esc(d.date)}${d.floor ? " · " + esc(d.floor) : ""}</span>
                  <span>${esc(d.source)}</span>
                </div>
              </div>
            `).join("")}
          </div>
          ${shownDeals.length > 8 ? `
            <div style="text-align:center;padding-top:4px;">
              <button class="bk-btn-sm" type="button" onclick="STATE_toggleAllCompDeals()" style="width:100%;">
                ${STATE.showAllCompDeals ? "收起至最近 8 条" : `查看全部 ${shownDeals.length} 套历史成交记录 ›`}
              </button>
            </div>
          ` : ""}
        `}
      </section>

      <!-- SECTION 4: 9-Dimension Deep Dossier & Owner Reviews -->
      <section class="card" id="sec-review" style="display:flex;flex-direction:column;gap:10px;">
        <h3 class="section-title">小区深度评测与9大维度档案</h3>
        <p class="text-sm" style="margin:0;color:var(--ink-soft);">${fmt(comp.summary)}</p>
        ${(() => {
          const dos = comp.dossier;
          const fmtRich = (txt) => esc(txt || "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
          if (dos) {
            const flags = (dos.risk_flags || []).map((rf) => `<span class="dossier-badge d-badge-risk">⚠ ${esc(rf)}</span>`).join("");
            const qWarn = /⚠️|差|漏水|渗水|维权|吵|噪|剥落|拥挤|故障/.test(dos.quality_sound || "");
            const lWarn = /⚠️|化工|垃圾|填埋|高压|加油站|高架|铁路|污泥|工业|航线/.test(dos.land_history || "");
            return `
              <div class="dossier-badges">
                <span class="dossier-badge d-badge-school">🎓 ${esc(dos.school_tier || "片区校网")}</span>
                <span class="dossier-badge d-badge-pm">🛡️ ${esc(dos.pm_short || comp.pm || "物业见详情")}</span>
                ${flags}
              </div>
              <div class="dossier-grid">
                <div class="dossier-group-hd"><span>📍 第一组 · 地段与核心配套</span><span class="muted-text text-xs fw-600">商圈 · 学区梯队 · 三甲医疗</span></div>
                <div class="dossier-item d-info">
                  <div class="dossier-hd">🛍️ 商圈配套与轨交通勤</div>
                  <div class="dossier-body">${fmtRich(dos.commerce)}</div>
                </div>
                <div class="dossier-item d-school">
                  <div class="dossier-hd">🎓 对口学区与梯队级别</div>
                  <div class="dossier-body">${fmtRich(dos.school_detail)}</div>
                </div>
                <div class="dossier-item d-info d-full">
                  <div class="dossier-hd">🏥 周边医疗与三甲资源</div>
                  <div class="dossier-body">${fmtRich(dos.medical)}</div>
                </div>

                <div class="dossier-group-hd"><span>🏡 第二组 · 居住品质与圈层</span><span class="muted-text text-xs fw-600">园林密度 · 住户画像 · 物业管理</span></div>
                <div class="dossier-item">
                  <div class="dossier-hd">🌳 小区内部环境与指标</div>
                  <div class="dossier-body">${fmtRich(dos.env_internal)}</div>
                </div>
                <div class="dossier-item">
                  <div class="dossier-hd">👥 住户年龄画像与圈层</div>
                  <div class="dossier-body">${fmtRich(dos.demographics)}</div>
                </div>
                <div class="dossier-item d-full">
                  <div class="dossier-hd">🛡️ 物业管理水平与费率</div>
                  <div class="dossier-body">${fmtRich(dos.pm_level)}</div>
                </div>

                <div class="dossier-group-hd"><span>⚠️ 第三组 · 历史质量与避坑红线</span><span class="muted-text text-xs fw-600">漏水隔音 · 土地前身 · 砍价实操</span></div>
                <div class="dossier-item ${qWarn ? "d-warn" : ""}">
                  <div class="dossier-hd">🔇 历史质量、漏水与隔音</div>
                  <div class="dossier-body">${fmtRich(dos.quality_sound)}</div>
                </div>
                <div class="dossier-item ${lWarn ? "d-warn" : ""}">
                  <div class="dossier-hd">☣️ 土地前身与嫌恶风险排查</div>
                  <div class="dossier-body">${fmtRich(dos.land_history)}</div>
                </div>
                <div class="dossier-item d-warn d-full">
                  <div class="dossier-hd">⚡ 买房实操注意事项与精准避坑</div>
                  <div class="dossier-body">${fmtRich(dos.extra_risks)}</div>
                </div>
              </div>
            `;
          }
          if (rd) {
            return `
              <div class="review-grid-4">
                <div class="review-block text-xs"><div class="fw-700" style="color:var(--primary);margin-bottom:3px;">小区环境与物业</div>${fmt(rd.environment)}</div>
                <div class="review-block text-xs"><div class="fw-700" style="color:var(--primary);margin-bottom:3px;">商业交通配套</div>${fmt(rd.amenities)}</div>
                <div class="review-block text-xs"><div class="fw-700" style="color:var(--primary);margin-bottom:3px;">对应学区</div>${fmt(rd.school)}</div>
                <div class="review-block text-xs"><div class="fw-700" style="color:var(--primary);margin-bottom:3px;">隔音与业主实评</div>${fmt(rd.sound_owner)}</div>
              </div>
              ${rd.pitfalls ? `<div class="review-block review-cons text-xs"><div class="fw-700" style="color:var(--amber);margin-bottom:3px;">⚠ 买房实操避坑</div>${fmt(rd.pitfalls)}</div>` : ""}
            `;
          }
          return "";
        })()}
        <div class="two-col-desktop" style="display:grid;gap:8px;">
          <div class="review-block review-pros">
            <div class="fw-700 text-sm" style="color:var(--green);">小区核心优势</div>
            <ul class="clean-list">${(comp.pros || []).map((p) => `<li>${fmt(p)}</li>`).join("")}</ul>
          </div>
          <div class="review-block review-cons">
            <div class="fw-700 text-sm" style="color:var(--amber);">短板与留意项</div>
            <ul class="clean-list">${(comp.cons || []).map((cn) => `<li>${fmt(cn)}</li>`).join("")}</ul>
          </div>
        </div>
        <div class="kv-grid">
          <div><span class="muted-text">行政区/板块：</span><strong>${esc(comp.district)} · ${esc(comp.sector)}</strong></div>
          <div><span class="muted-text">物业参考：</span><strong>${esc(comp.pm || "见上方档案")}</strong></div>
          <div><span class="muted-text">年代/热度：</span><span>${esc(comp.built)}</span></div>
          <div><span class="muted-text">标签定位：</span><span>${esc(comp.tag)}</span></div>
        </div>
      </section>
    `;

    window.STATE = STATE;
    checkOverflow();
  }

  /* =========================================================
     TAB 2: FULL CLOSED DEALS LEDGER (查成交)
     ========================================================= */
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
      if (STATE.allDealsError) {
        document.getElementById("tab-deals").innerHTML = `
          <div class="card" style="margin-top:10px;text-align:center;padding:24px 14px;">
            <div class="fw-700 text-sm" style="margin-bottom:6px;">全量成交库加载超时或中断</div>
            <div class="text-xs muted-text" style="margin-bottom:12px;">${esc(STATE.allDealsError)}</div>
            <button class="bk-btn-sm bk-btn-primary" type="button" onclick="retryAllDeals()">重新加载</button>
          </div>
        `;
        return;
      }
      ensureAllDeals();
      const pct = STATE.allDealsPct || 12;
      document.getElementById("tab-deals").innerHTML = `
        <div class="card" style="margin-top:10px;">
          <div class="bk-loading-box" style="margin:0;">
            <div class="bk-load-head">
              <span class="fw-700 text-sm">正在下载全苏州 5 大区 ${STATE.core?.meta?.total_deals || "9,004"} 套实盘明细...</span>
              <span class="fw-700 text-sm tnum" style="color:var(--primary);" id="all-deals-prog-pct">${pct}%</span>
            </div>
            <div class="bk-prog-track"><div class="bk-prog-fill" id="all-deals-prog-bar" style="width:${pct}%;"></div></div>
            <div class="bk-load-sub tnum" id="all-deals-prog-sub">${esc(STATE.allDealsStage || "约 2.8 MB，下载完成后本地缓存秒开")}</div>
          </div>
        </div>
      `;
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
      f.district !== "全部", f.sector !== "全部", f.compound !== "全部",
      f.year !== "全部", f.areaBucket !== "all", f.sortBy !== "date_desc",
    ].filter(Boolean).length;

    const rows = getFilteredDeals();
    const pageSize = 50;
    const maxPage = Math.max(1, Math.ceil(rows.length / pageSize));
    if (STATE.dealsPage > maxPage) STATE.dealsPage = maxPage;
    const slice = rows.slice((STATE.dealsPage - 1) * pageSize, STATE.dealsPage * pageSize);

    document.getElementById("tab-deals").innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
        <div class="card-head-row">
          <h2 class="section-title tnum">全苏州真实成交（${rows.length} / ${all.length}套）</h2>
          <button class="bk-btn-sm bk-btn-primary" type="button" onclick="exportFilteredCSV()">导出 CSV</button>
        </div>

        <div class="deals-toolbar">
          <input type="search" value="${esc(f.q)}" placeholder="搜任意小区名 / 板块 / 楼层..." class="text-input" oninput="STATE_updateDealsFilter('q',this.value)" />
          <button class="bk-btn-sm mobile-only ${activeFilterCnt || STATE.dealsFilterOpen ? "bk-btn-primary" : ""}" type="button" onclick="STATE_toggleDealsFilter()">
            筛选${activeFilterCnt ? `(${activeFilterCnt})` : ""} ▾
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
            ${["全部", ...(STATE.core.meta.years || ["2026","2025","2024"])].map((y) => `<option value="${y}" ${f.year === y ? "selected" : ""}>年份:${y === "全部" ? "全部(含24–25)" : y + "年"}</option>`).join("")}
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
          ${activeFilterCnt ? `<button class="bk-btn-sm" type="button" onclick="STATE_resetDealsFilter()">清空筛选</button>` : ""}
        </div>

        <div class="mobile-cards-block list-stack">
          ${slice.map((d) => `
            <div class="hairline-row tnum">
              <div class="row-top">
                <span class="fw-700 text-sm">${esc(d.compound)} <span class="muted-text text-xs fw-600">· ${esc(d.district)}/${esc(d.sector)}</span></span>
                <span style="white-space:nowrap;"><strong style="color:var(--price);font-size:15px;">${d.total}万</strong> <span class="text-xs muted-text">${d.unit}w/㎡</span></span>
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
                  <td class="fw-700" style="color:var(--price);">${d.total}万</td><td>${d.unit}w/㎡</td>
                  <td>${esc(d.floor || "—")}</td><td class="muted-text">${esc(d.source)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <div class="pager-row text-xs muted-text tnum">
          <span>第 ${STATE.dealsPage} / ${maxPage} 页</span>
          <div style="display:flex;gap:6px;">
            <button class="bk-btn-sm" type="button" onclick="STATE_stepDealsPage(-1, ${maxPage})">上一页</button>
            <button class="bk-btn-sm" type="button" onclick="STATE_stepDealsPage(1, ${maxPage})">下一页</button>
          </div>
        </div>
      </div>
    `;
    checkOverflow();
  }

  window.STATE_toggleDealsFilter = function () { STATE.dealsFilterOpen = !STATE.dealsFilterOpen; renderDealsTab(); };
  window.STATE_resetDealsFilter = function () {
    STATE.dealsFilter = { district: "全部", sector: "全部", compound: "全部", year: "2026", areaBucket: "all", q: "", sortBy: "date_desc" };
    STATE.dealsPage = 1;
    renderDealsTab();
  };
  window.STATE_updateDealsFilter = function (key, val, keepPage) {
    STATE.dealsFilter[key] = val;
    if (key === "district") { STATE.dealsFilter.sector = "全部"; STATE.dealsFilter.compound = "全部"; }
    else if (key === "sector") { STATE.dealsFilter.compound = "全部"; }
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

  /* =========================================================
     TAB 3: MARKET MATRIX & BUDGET REVERSE PICKER (看行情)
     ========================================================= */
  function renderMatrix() {
    const m = STATE.core.meta;
    const md = STATE.matrixDistrict;
    const dc = m.district_deal_counts || {};
    const s4Total = (dc["吴中区"] || 0) + (dc["姑苏区"] || 0) + (dc["吴江区"] || 0) + (dc["相城区"] || 0);
    const sub = STATE.matrixSubTab;
    const budgetKey = STATE.matrixBudget;

    const sectors = md === "全部" ? STATE.core.sectors : STATE.core.sectors.filter((s) => s.district === md);
    const maxU = Math.max(...sectors.map((s) => s.stats.unit_max || 0), 7.5);

    let bodyHtml = "";
    if (sub === "sectors") {
      bodyHtml = `
        <div class="list-stack">
          ${sectors.map((s, idx) => {
            const st = s.stats;
            const leftPct = ((st.unit_min / maxU) * 100).toFixed(1);
            const wPct = Math.max(3, ((st.unit_max - st.unit_min) / maxU) * 100).toFixed(1);
            const medPct = ((st.unit_med / maxU) * 100).toFixed(1);
            const col = CHART_COLORS[idx % CHART_COLORS.length];
            return `
              <div class="hairline-row tnum" style="cursor:pointer;" onclick="jumpToAreaFeed('${esc(s.district)}','${esc(s.sector)}')">
                <div class="row-top">
                  <span class="fw-700 text-sm"><span class="bk-tag bk-tag-blue" style="margin-right:4px;">${esc(s.district)}</span>${esc(s.sector)}</span>
                  <span style="white-space:nowrap;"><strong style="color:var(--price);">${st.unit_med}w/㎡</strong> <span class="muted-text text-xs">· ${st.count}套 ›</span></span>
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
      `;
    } else if (sub === "school_dual") {
      const sf = STATE.matrixSchoolFilter || "all";
      const picks = STATE.core.compounds.filter((c) => {
        if (md !== "全部" && c.district !== md) return false;
        if (!c.dual_bath_ok) return false;
        const tc = getSchoolTierCode(c);
        if (sf === "t1" && tc !== "T1") return false;
        if (sf !== "t1" && !["T1", "T2"].includes(tc)) return false;
        if (sf === "u350" && (c.stats?.total_med || 999) > 360) return false;
        return (c.stats?.count || 0) > 0;
      }).sort((a, b) => (b.stats?.count || 0) - (a.stats?.count || 0));

      bodyHtml = `
        <div class="chip-scroll" style="margin-bottom:8px;">
          <button class="pill-btn ${sf === "all" ? "active" : ""}" type="button" onclick="STATE_setMatrixSchool('all')">全部T1+T2强学区双卫</button>
          <button class="pill-btn ${sf === "t1" ? "active" : ""}" type="button" onclick="STATE_setMatrixSchool('t1')">🎓 仅T1顶尖名校</button>
          <button class="pill-btn ${sf === "u350" ? "active" : ""}" type="button" onclick="STATE_setMatrixSchool('u350')">💰 350万内强校双卫</button>
        </div>
        <div class="text-xs muted-text" style="margin-bottom:6px;">为您精选 ${picks.length} 个「T1/T2强学区 + 双卫含独卫」标杆盘 · 支持一键PK</div>
        <div class="list-stack">
          ${picks.map((c) => {
            const st = c.stats || {};
            const sp = c.specs || {};
            const isPk = STATE.compareIds.includes(c.id);
            return `
              <div class="hairline-row tnum" style="cursor:pointer;" onclick="openCompound('${esc(c.id)}');switchTab('explore');">
                <div class="row-top">
                  <div class="row-left">
                    <span class="fw-700 text-sm">${esc(c.name)}</span>
                    <span class="bk-tag bk-tag-green">${esc(getSchoolTierCode(c))}</span>
                    <span class="muted-text text-xs">${esc(c.district)}/${esc(c.sector)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    <strong style="color:var(--price);font-size:14px;white-space:nowrap;">${st.total_med}万</strong>
                    <button class="bk-pk-mini ${isPk ? "active" : ""}" type="button" data-pk-id="${esc(c.id)}" onclick="toggleCompare('${esc(c.id)}', event)">${isPk ? "✓已加" : "+对比"}</button>
                  </div>
                </div>
                <div class="row-top text-xs muted-text">
                  <span style="color:var(--green);font-weight:600;">🎓 ${esc(shortSchoolBadge(c))}</span>
                  <span>主力 ${sp.p25_total || st.total_min}–${sp.p75_total || st.total_max}万 · ${st.count}套</span>
                </div>
              </div>
            `;
          }).join("")}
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
          ${BUDGET_OPTS.filter((x) => x[0] !== "all").map(([k, lbl]) =>
            `<button class="pill-btn ${budgetKey === k ? "active" : ""}" type="button" onclick="STATE_setMatrixBudget('${k}')">${lbl}</button>`
          ).join("")}
        </div>
        <div class="text-xs muted-text" style="margin-bottom:6px;">匹配 ${matches.length} 个具体户型 · 点击直接打开小区走势</div>
        <div class="list-stack">
          ${matches.slice(0, 80).map(({ c, l, st }) => `
            <div class="hairline-row tnum" style="cursor:pointer;" onclick="jumpToLayout('${esc(c.id)}','${esc(l.id)}')">
              <div class="row-top">
                <span class="fw-700 text-sm">${esc(c.name)} <span class="muted-text text-xs fw-600">· ${esc(c.district)}/${esc(c.sector)}</span></span>
                <span style="white-space:nowrap;"><strong style="color:var(--price);">${st.total_med}万</strong> <span class="muted-text text-xs">(${st.unit_med}w)</span></span>
              </div>
              <div class="row-top text-xs">
                <span style="color:var(--primary);font-weight:600;">${esc(l.name)}（${st.count}套）</span>
                <span class="muted-text">${st.total_min}–${st.total_max}万</span>
              </div>
            </div>
          `).join("")}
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
          <input type="search" class="text-input" value="${esc(STATE.peerQuery)}" placeholder="搜索其余 ${STATE.core.peers.length} 个参照小区..." oninput="STATE_setPeerQuery(this.value)" />
        </div>
        <div class="text-xs muted-text" style="margin-bottom:6px;">匹配 ${peers.length} 盘${peers.length > 100 ? "（显示前 100 条）" : ""} · 点击查该盘成交记录</div>
        <div class="list-stack">
          ${peers.slice(0, 100).map((p) => `
            <div class="hairline-row tnum" style="cursor:pointer;" onclick="jumpToDealsCompound('${esc(p.compound)}','${esc(p.district)}',${p.stats_scope === "2024–2025" ? "true" : "false"})">
              <div class="row-top">
                <span class="fw-700 text-sm" style="color:var(--primary);">${esc(p.compound)}</span>
                <span style="white-space:nowrap;"><strong style="color:var(--price);">${p.stats.total_med}万</strong> <span class="muted-text text-xs">${p.stats.unit_med}w/㎡ · ${p.stats.count}套</span></span>
              </div>
              <div class="row-top text-xs muted-text">
                <span>${esc(p.district)} · ${esc(p.sector)}</span>
                <span>区间 ${p.stats.total_min}–${p.stats.total_max}万</span>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    }

    document.getElementById("tab-matrix").innerHTML = `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
        <div class="summary-strip tnum">
          <div class="stat-chip">全苏州5区：<strong>${m.total_deals}套</strong>（${m.total_compounds_covered}盘）</div>
          <div class="stat-chip">工业园区：<strong>${dc["工业园区"] || 0}套</strong></div>
          <div class="stat-chip">其余四大区：<strong>${s4Total}套</strong>（吴中${dc["吴中区"]||0} / 吴江${dc["吴江区"]||0} / 姑苏${dc["姑苏区"]||0} / 相城${dc["相城区"]||0}）</div>
        </div>
        <div class="chip-scroll">
          ${["全部", ...DISTRICTS].map((d) => {
            const n = d === "全部" ? m.total_deals : (dc[d] || 0);
            return `<button class="pill-btn ${md === d ? "active" : ""}" type="button" onclick="STATE_setMatrixDist('${esc(d)}')">${esc(d === "全部" ? `全部5区(${n})` : `${d}(${n})`)}</button>`;
          }).join("")}
        </div>
        <div class="seg-control" style="display:grid;">
          <button class="seg-btn ${sub === "sectors" ? "active" : ""}" type="button" onclick="STATE_setMatrixSub('sectors')">板块价带</button>
          <button class="seg-btn ${sub === "school_dual" ? "active" : ""}" type="button" onclick="STATE_setMatrixSub('school_dual')">学区×双卫</button>
          <button class="seg-btn ${sub === "budget" ? "active" : ""}" type="button" onclick="STATE_setMatrixSub('budget')">预算选户型</button>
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
  window.STATE_setMatrixSchool = function (k) { STATE.matrixSchoolFilter = k; renderMatrix(); };
  window.STATE_setPeerQuery = function (q) { STATE.peerQuery = q; renderMatrix(); };

  window.jumpToAreaFeed = function (dist, sec) {
    STATE.district = dist;
    STATE.sector = sec;
    STATE.view = "list";
    document.body.setAttribute("data-view", "list");
    switchTab("explore");
  };

  window.jumpToLayout = function (cid, lid) {
    STATE.selectedCompId = cid;
    STATE.selectedLayoutId = lid;
    STATE.showAllCompDeals = false;
    STATE.view = "detail";
    document.body.setAttribute("data-view", "detail");
    switchTab("explore");
    ensureCompoundDeals(cid);
  };

  window.jumpToDealsCompound = function (cname, dist, useAllYears = false) {
    STATE.dealsFilter.district = dist || "全部";
    STATE.dealsFilter.compound = cname;
    STATE.dealsFilter.sector = "全部";
    STATE.dealsFilter.year = useAllYears ? "全部" : "2026";
    STATE.dealsPage = 1;
    switchTab("deals");
  };

  /* =========================================================
     TAB 4: ISOLATED NEW BUILDS (看新房)
     ========================================================= */
  window.STATE_setNbDist = function (d) { STATE.nbDistrict = d; renderNewBuilds(); };

  function renderNewBuilds() {
    const allNbs = STATE.core.new_builds || [];
    const nbd = STATE.nbDistrict;
    const nbs = nbd === "全部" ? allNbs : allNbs.filter((n) => n.district === nbd);
    document.getElementById("tab-newbuilds").innerHTML = `
      <div class="card review-block review-cons" style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
        <div class="fw-700 text-sm" style="color:var(--amber);">五大区在售新房与尾盘参考（共${allNbs.length}盘 · 与二手实盘严格隔离）</div>
        <div class="text-xs muted-text">新房备案/网签参考仅作对比，不参与前 3 页二手成交统计。</div>
        <div class="chip-scroll">
          ${["全部", ...DISTRICTS].map((d) => {
            const cnt = d === "全部" ? allNbs.length : allNbs.filter((x) => x.district === d).length;
            return `<button class="pill-btn ${nbd === d ? "active" : ""}" type="button" onclick="STATE_setNbDist('${esc(d)}')">${esc(d)}(${cnt})</button>`;
          }).join("")}
        </div>
      </div>
      ${nbs.map((nb) => `
        <div class="card" style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
          <div class="row-top">
            <div>
              <h3 class="bk-hero-title" style="font-size:17px;"><span class="bk-tag bk-tag-blue" style="margin-right:6px;">${esc(nb.district)}</span>${esc(nb.name)}</h3>
              <div class="text-xs muted-text" style="margin-top:2px;">${esc(nb.sector)} · ${esc(nb.school)} · ${esc(nb.status)}</div>
            </div>
            <span class="fw-700 tnum" style="color:var(--price);white-space:nowrap;">${esc(nb.unit_price_ref)}</span>
          </div>
          <div class="text-xs muted-text">${esc(nb.specs)}</div>
          <ul class="clean-list">${(nb.layouts || []).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
          <div class="two-col-desktop" style="display:grid;gap:8px;">
            <div class="review-block review-pros text-xs"><div class="fw-700" style="color:var(--green);margin-bottom:3px;">亮点</div>${fmt(nb.pros)}</div>
            <div class="review-block review-cons text-xs"><div class="fw-700" style="color:var(--amber);margin-bottom:3px;">提醒</div>${fmt(nb.cons)}</div>
          </div>
          ${(nb.images && nb.images.length) ? `
            <div class="gallery-grid">
              ${nb.images.map((im) => `
                <div class="thumb-card" onclick="openStandaloneLb('${esc(im.file)}','${esc(im.caption)}')">
                  <img src="${resolveThumb(im.file)}" alt="${esc(im.caption)}" />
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

  /* =========================================================
     TAB SWITCHING, LIGHTBOX & SERVICE WORKER
     ========================================================= */
  window.switchTab = function (t) {
    closeFilterPanel();
    STATE.tab = t;
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === t);
    });
    ["explore", "deals", "matrix", "newbuilds"].forEach((id) => {
      document.getElementById("tab-" + id).classList.toggle("hidden", id !== t);
    });
    if (t === "explore") {
      refreshFeedUI();
      if (STATE.view === "detail" || window.innerWidth >= 960) renderCompoundDetail();
    }
    if (t === "deals") renderDealsTab();
    if (t === "matrix") renderMatrix();
    if (t === "newbuilds") renderNewBuilds();
    window.scrollTo({ top: 0 });
  };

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

  let lbReqSeq = 0;

  async function loadHdImageIntoLightbox(file, seq) {
    const hdBar = document.getElementById("lb-hd-bar");
    const hdText = document.getElementById("lb-hd-text");
    const hdFill = document.getElementById("lb-hd-fill");
    const imgEl = document.getElementById("lb-img");
    if (!STATE.hdBlobCache) STATE.hdBlobCache = {};
    if (STATE.hdBlobCache[file]) {
      if (seq === lbReqSeq) {
        imgEl.src = STATE.hdBlobCache[file];
        if (hdBar) hdBar.classList.add("hidden");
      }
      return;
    }
    if (hdBar) hdBar.classList.remove("hidden");
    if (hdText) hdText.textContent = "加载高清原图 15%...";
    if (hdFill) hdFill.style.width = "15%";
    try {
      const resp = await fetch(resolveAsset(file));
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const total = parseInt(resp.headers.get("Content-Length") || "0", 10) || 180000;
      let blob;
      if (resp.body && resp.body.getReader) {
        const reader = resp.body.getReader();
        const parts = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          loaded += value.byteLength;
          if (seq !== lbReqSeq) return;
          const pct = Math.min(95, Math.max(20, Math.round((loaded / total) * 100)));
          if (hdText) hdText.textContent = `加载高清原图 ${pct}%`;
          if (hdFill) hdFill.style.width = pct + "%";
        }
        blob = new Blob(parts, { type: "image/webp" });
      } else {
        blob = await resp.blob();
      }
      const objUrl = URL.createObjectURL(blob);
      STATE.hdBlobCache[file] = objUrl;
      if (seq === lbReqSeq) {
        imgEl.src = objUrl;
        if (hdBar) hdBar.classList.add("hidden");
      }
    } catch (_) {
      if (seq === lbReqSeq && hdText) {
        hdText.textContent = "原图加载偏慢（当前为预览图）";
        if (hdFill) hdFill.style.width = "100%";
      }
    }
  }

  function showLb() {
    const it = STATE.lbList[STATE.lbIdx];
    if (!it) return;
    lbReqSeq += 1;
    const seq = lbReqSeq;
    // Show instant preloaded thumbnail immediately so lightbox is NEVER blank, then swap in HD
    document.getElementById("lb-img").src = resolveThumb(it.file);
    document.getElementById("lb-caption").textContent = `${it.caption} (${STATE.lbIdx + 1}/${STATE.lbList.length})`;
    const stage = document.getElementById("lb-stage");
    stage.classList.toggle("zoomed", STATE.lbZoomed);
    document.getElementById("lb-zoom-btn").textContent = STATE.lbZoomed ? "还原" : "放大";
    document.getElementById("lightbox").classList.add("open");
    loadHdImageIntoLightbox(it.file, seq);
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
    if (STATE.swWaiting) STATE.swWaiting.postMessage({ type: "SKIP_WAITING" });
    else window.location.reload();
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
      if (!refreshing) { refreshing = true; window.location.reload(); }
    });
  }

  window.addEventListener("resize", () => {
    if (STATE.core && STATE.tab === "explore" && (STATE.view === "detail" || window.innerWidth >= 960)) {
      renderCompoundDetail();
    } else {
      checkOverflow();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      window.closeLightbox();
      window.closeInstallModal();
      window.closeFilterPanel();
      window.closePkModal();
    }
    if (document.getElementById("lightbox").classList.contains("open")) {
      if (e.key === "ArrowLeft") window.stepLightbox(-1);
      if (e.key === "ArrowRight") window.stepLightbox(1);
    }
  });

  window.retryBoot = function () {
    boot();
  };

  async function boot() {
    loadPrefs();
    registerSW();
    requestPersistentStorage();
    const updateBootUI = (title, pct, stage) => {
      const tEl = document.getElementById("boot-load-title");
      const pEl = document.getElementById("boot-load-pct");
      const bEl = document.getElementById("boot-load-bar");
      const sEl = document.getElementById("boot-load-sub");
      const lbl = document.getElementById("cutoff-label");
      if (tEl && title) tEl.textContent = title;
      if (pEl) pEl.textContent = pct + "%";
      if (bEl) bEl.style.width = pct + "%";
      if (sEl) sEl.textContent = stage;
      if (lbl && !STATE.ready) lbl.textContent = `加载数据与图片中 ${pct}%`;
      setTopProgress(pct, pct >= 100);
    };
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("demo_loading") === "1") {
        updateBootUI("[2/2] 正在预加载 508 张户型与实盘缩略图...", 64, "已加载 1.85 MB / 约 3.17 MB · 加载完毕统一显示");
        checkOverflow();
        return;
      }

      // Parallel preload: core.json (~1.62MB raw) + compact thumbs.json (~1.56MB) via stall-proof XHR
      let coreLoaded = 0, thumbLoaded = 0;
      let corePct = 0, thumbPct = 0;
      let coreStage = "", thumbStage = "";
      let coreDone = false, appRendered = false;
      const CORE_EST = 2832710, THUMB_EST = 1633128, TOTAL_EST = CORE_EST + THUMB_EST;

      const finishRender = () => {
        if (appRendered || !STATE.core) return;
        appRendered = true;
        STATE.ready = true;
        updateBootUI("加载完成", 100, "全部实盘就绪");

        const qComp = params.get("comp");
        const qDist = params.get("dist");
        const qTab = params.get("tab");
        const qSub = params.get("sub");
        const qPanel = params.get("panel");
        const qLayout = params.get("layout");
        const qPk = params.get("pk");

        if (qDist && DISTRICTS.includes(qDist)) STATE.district = qDist;
        if (qSub && ["sectors", "school_dual", "budget", "peers"].includes(qSub)) STATE.matrixSubTab = qSub;
        if (qPk) {
          const pkIds = qPk.split(",").map((s) => s.trim()).filter((id) => STATE.core.compounds.some((c) => c.id === id)).slice(0, 4);
          if (pkIds.length) {
            STATE.compareIds = pkIds;
            saveCompare();
          }
        }

        let initialComp = STATE.core.compounds.find((c) => c.id === "zhongyangjingcheng") || STATE.core.compounds[0];
        if (qComp) {
          const hit = STATE.core.compounds.find((c) => c.id === qComp || c.name === qComp);
          if (hit) {
            initialComp = hit;
            STATE.view = "detail";
            document.body.setAttribute("data-view", "detail");
          }
        }
        STATE.selectedCompId = initialComp ? initialComp.id : "";
        if (qLayout && initialComp && initialComp.layouts.some((l) => l.id === qLayout)) {
          STATE.selectedLayoutId = qLayout;
        }

        renderHeaderMeta();
        renderPkFloatBar();
        if (STATE.view === "detail" || window.innerWidth >= 960) {
          ensureCompoundDeals(STATE.selectedCompId);
        }
        if (qTab && ["explore", "deals", "matrix", "newbuilds"].includes(qTab)) {
          window.switchTab(qTab);
        } else {
          window.switchTab("explore");
        }
        if (qPanel && ["area", "price", "more", "sort"].includes(qPanel)) {
          window.toggleFilterPanel(qPanel);
        }
        if (qPk && STATE.compareIds.length) {
          window.openPkModal();
        }
      };

      window.skipThumbsWait = function () {
        if (STATE.core && !appRendered) finishRender();
      };

      const syncCombinedProgress = () => {
        if (appRendered) return;
        const pct = Math.min(99, Math.max(8, Math.round(corePct * 0.55 + thumbPct * 0.45)));
        const got = coreLoaded + thumbLoaded;
        const baseMsg = (coreStage.includes("重连") ? coreStage : (thumbStage.includes("重连") ? thumbStage : ""))
          || (got > 0 ? `已加载 ${fmtBytes(got)} / 约 ${fmtBytes(TOTAL_EST)}（数据 + 508张缩略图）` : "正在连接服务器...");
        const sEl = document.getElementById("boot-load-sub");
        updateBootUI("正在加载五大区实盘与全部图片...", pct, baseMsg);
        if (coreDone && sEl) {
          sEl.innerHTML = `<span>${esc(baseMsg)}</span><button class="link-btn" type="button" onclick="skipThumbsWait()">先看数据（图片后台继续）›</button>`;
        }
      };

      const corePromise = fetchJsonWithProgress("./data/core.json", CORE_EST, ({ pct, loaded, stage }) => {
        corePct = pct;
        coreLoaded = loaded || coreLoaded;
        coreStage = stage || "";
        syncCombinedProgress();
      }).then((data) => {
        STATE.core = data;
        coreDone = true;
        corePct = 100;
        syncCombinedProgress();
        return data;
      });

      const thumbsPromise = fetchJsonWithProgress("./data/thumbs.json", THUMB_EST, ({ pct, loaded, stage }) => {
        thumbPct = pct;
        thumbLoaded = loaded || thumbLoaded;
        thumbStage = stage || "";
        syncCombinedProgress();
      }).then((tData) => {
        STATE.thumbs = tData || {};
        thumbPct = 100;
        if (appRendered) {
          // If user skipped ahead, seamlessly paint newly arrived thumbnails!
          if (STATE.tab === "explore") {
            renderFeedList();
            if (STATE.view === "detail" || window.innerWidth >= 960) renderCompoundDetail();
          }
        }
        return tData;
      }).catch((tErr) => {
        STATE.thumbs = {};
        window.__recordPwaError("Thumbs bundle fallback: " + tErr);
        return {};
      });

      await Promise.all([corePromise, thumbsPromise]);
      finishRender();
      // Background incremental check (~150B version.json): only re-downloads files whose hash changed!
      setTimeout(() => checkIncrementalUpdates(), 1200);
    } catch (err) {
      window.__recordPwaError("Boot failed: " + err);
      document.getElementById("comp-feed").innerHTML = `
        <div class="bk-loading-box" style="text-align:center;">
          <div class="fw-700 text-sm">数据加载失败或网络超时</div>
          <div class="text-xs muted-text">${esc(err)}</div>
          <div><button class="bk-btn-sm bk-btn-primary" type="button" onclick="retryBoot()">点击重新加载</button></div>
        </div>
      `;
    }
  }

  boot();
})();
