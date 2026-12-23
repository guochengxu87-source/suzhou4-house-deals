let D = null;
const CHART_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48'];
let compState = { dist: 'ALL', budget: 'ALL', bath: 'ALL', kw: '' };
let ltState = { dist: 'ALL', mode: 'ALL', kw: '' };
let dealState = { dist: 'ALL', budget: '200-500', kw: '' };
let allExpanded = false;
let deferredPrompt = null;
let waitingSw = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function periodToNum(s) {
  const str = String(s || '');
  if (str.includes('2025年底')) return 2025.95;
  if (str.includes('2024参考')) return 2024.50;
  let m = str.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return Number(m[1]) + (Number(m[2]) - 1) / 12 + (Number(m[3]) - 1) / 365;
  m = str.match(/(\d{4})-(\d{1,2})(?:~(\d{1,2}))?/);
  if (m) {
    const mm = m[3] ? (Number(m[2]) + Number(m[3])) / 2 : Number(m[2]);
    return Number(m[1]) + (mm - 0.5) / 12;
  }
  m = str.match(/(\d{4})/);
  return m ? Number(m[1]) + 0.5 : 2026.0;
}
function shortPeriod(s) {
  const str = String(s || '');
  if (str.includes('2024')) return '24参考';
  if (str.includes('2025年底')) return '25底';
  const m = str.match(/(\d{4})-(\d{1,2})/);
  return m ? `${m[1].slice(2)}/${m[2].padStart(2, '0')}` : str.slice(0, 6);
}
window.setReadout = function (id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt;
};
function buildAxis(allVals, allTimes, w, h, padL=44, padR=18, padT=18, padB=26, minYSpan=28) {
  let minT = Math.min(...allTimes), maxT = Math.max(...allTimes);
  if (maxT - minT < 0.35) { minT -= 0.25; maxT += 0.25; }
  else { const sp = maxT - minT; minT -= sp * 0.06; maxT += sp * 0.08; }
  let minV = Math.min(...allVals), maxV = Math.max(...allVals);
  if (maxV - minV < minYSpan) {
    const pad = (minYSpan - (maxV - minV)) / 2;
    minV = Math.max(0, minV - pad); maxV += pad;
  } else {
    const sp = maxV - minV;
    minV = Math.max(0, minV - sp * 0.14); maxV += sp * 0.14;
  }
  const iw = w - padL - padR, ih = h - padT - padB;
  return {
    padL, padR, padT, padB, iw, ih, minT, maxT, minV, maxV,
    mx: t => padL + ((t - minT) / (maxT - minT)) * iw,
    my: v => padT + ih - ((v - minV) / (maxV - minV)) * ih
  };
}
function renderLayoutTotalSVG(ly, color, readoutId, w=360, h=168) {
  const est = (ly.est_trend_3y || []).map(p => ({ t: periodToNum(p.period), v: Number(p.total_wan), label: p.period, src: p.src }));
  const real = (ly.deal_trend || []).map(p => ({ t: periodToNum(p.period), v: Number(p.total_wan), label: p.period, unit: p.unit_wan, area: p.area_sqm, src: p.src, note: p.note }));
  const all = [...est, ...real];
  if (!all.length) return '';
  const ax = buildAxis(all.map(x => x.v), all.map(x => x.t), w, h, 46, 18, 18, 26, 28);
  let yGrid = '';
  for (let g = 0; g <= 3; g++) {
    const v = ax.minV + ((ax.maxV - ax.minV) * g) / 3;
    const y = ax.my(v);
    yGrid += `<line x1="${ax.padL}" y1="${y.toFixed(1)}" x2="${w - ax.padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
    yGrid += `<text x="${ax.padL - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--muted)">${Math.round(v)}万</text>`;
  }
  const tickSrc = [...est];
  if (real.length && (!est.length || real[real.length - 1].t > est[est.length - 1].t + 0.08)) tickSrc.push(real[real.length - 1]);
  let lastTickX = -999;
  const xTicks = tickSrc.map(p => {
    const x = ax.mx(p.t);
    if (x - lastTickX < 46) return '';
    lastTickX = x;
    return `<text x="${x.toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(shortPeriod(p.label))}</text>`;
  }).join('');
  const estPoly = est.length >= 2 ? `<polyline fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-dasharray="4,3" points="${est.map(p => `${ax.mx(p.t).toFixed(1)},${ax.my(p.v).toFixed(1)}`).join(' ')}"/>` : '';
  const estDots = est.map((p, i) => {
    const cx = ax.mx(p.t).toFixed(1), cy = ax.my(p.v).toFixed(1);
    const tip = esc(`${p.label} 同均价×${ly.rep_area}㎡折算 ≈ ${p.v}万 (${p.src})`).replace(/'/g, '&#39;');
    const lbl = (i === 0 || (!real.length && i === est.length - 1)) ? `<text x="${cx}" y="${(Number(cy) - 7).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--muted)">${Math.round(p.v)}万</text>` : '';
    return `<circle cx="${cx}" cy="${cy}" r="3.2" fill="var(--card)" stroke="#64748b" stroke-width="1.6" style="cursor:pointer" onclick="setReadout('${readoutId}','${tip}')" onmousemove="setReadout('${readoutId}','${tip}')"/>${lbl}`;
  }).join('');
  const realPoly = real.length >= 2 ? `<polyline fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" points="${real.map(p => `${ax.mx(p.t).toFixed(1)},${ax.my(p.v).toFixed(1)}`).join(' ')}"/>` : '';
  const shownBoxes = [];
  const realLabels = new Array(real.length).fill('');
  for (let i = real.length - 1; i >= 0; i--) {
    const p = real[i];
    const cx = ax.mx(p.t), cy = ax.my(p.v);
    const conflict = shownBoxes.some(b => Math.abs(cx - b.x) < 46 && Math.abs(cy - b.y) < 18);
    if (i === real.length - 1 || !conflict) {
      shownBoxes.push({ x: cx, y: cy });
      const anchor = cx > w - 42 ? 'end' : (cx < ax.padL + 26 ? 'start' : 'middle');
      const dy = cy < ax.padT + 14 ? 14 : -8;
      realLabels[i] = `<text x="${cx.toFixed(1)}" y="${(cy + dy).toFixed(1)}" text-anchor="${anchor}" font-size="10.5" font-weight="700" fill="var(--text)">${p.v}万</text>`;
    }
  }
  const realDots = real.map((p, i) => {
    const cx = ax.mx(p.t), cy = ax.my(p.v);
    const tip = esc(`实盘 ${p.label} · ${p.area}㎡ · 总价 ${p.v}万 (${p.unit}w/㎡) · ${p.note || p.src}`).replace(/'/g, '&#39;');
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.2" fill="${color}" stroke="#fff" stroke-width="1.5" style="cursor:pointer" onclick="setReadout('${readoutId}','${tip}')" onmousemove="setReadout('${readoutId}','${tip}')"/>${realLabels[i]}`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;height:auto;display:block;">
    ${yGrid}<line x1="${ax.padL}" y1="${ax.padT}" x2="${ax.padL}" y2="${ax.padT+ax.ih}" stroke="var(--border)"/><line x1="${ax.padL}" y1="${ax.padT+ax.ih}" x2="${w-ax.padR}" y2="${ax.padT+ax.ih}" stroke="var(--border)"/>
    ${xTicks}${estPoly}${estDots}${realPoly}${realDots}
  </svg>`;
}
function renderCompoundOverlayTotalSVG(c, readoutId, w=660, h=210) {
  const layouts = c.layouts || [];
  const allVals = [], allTimes = [];
  layouts.forEach(ly => {
    (ly.est_trend_3y || []).forEach(p => { allVals.push(Number(p.total_wan)); allTimes.push(periodToNum(p.period)); });
    (ly.deal_trend || []).forEach(p => { allVals.push(Number(p.total_wan)); allTimes.push(periodToNum(p.period)); });
  });
  if (!allVals.length) return '';
  const ax = buildAxis(allVals, allTimes, w, h, 48, 22, 18, 28, 35);
  let yGrid = '';
  for (let g = 0; g <= 4; g++) {
    const v = ax.minV + ((ax.maxV - ax.minV) * g) / 4;
    const y = ax.my(v);
    yGrid += `<line x1="${ax.padL}" y1="${y.toFixed(1)}" x2="${w-ax.padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3,3"/>`;
    yGrid += `<text x="${ax.padL-6}" y="${(y+4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--muted)">${Math.round(v)}万</text>`;
  }
  let lastX = -999;
  const xTicks = (c.trend_3y || []).map(p => {
    const x = ax.mx(periodToNum(p.period));
    if (x - lastX < 55) return '';
    lastX = x;
    return `<text x="${x.toFixed(1)}" y="${h-8}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${esc(shortPeriod(p.period))}</text>`;
  }).join('');
  let seriesSvg = '';
  layouts.forEach((ly, i) => {
    const color = CHART_COLORS[i % CHART_COLORS.length];
    const est = (ly.est_trend_3y || []).map(p => ({ t: periodToNum(p.period), v: Number(p.total_wan), label: p.period }));
    const real = (ly.deal_trend || []).map(p => ({ t: periodToNum(p.period), v: Number(p.total_wan), label: p.period, area: p.area_sqm, unit: p.unit_wan }));
    if (est.length >= 2) seriesSvg += `<polyline fill="none" stroke="${color}" stroke-opacity="0.4" stroke-width="1.8" stroke-dasharray="4,3" points="${est.map(p => `${ax.mx(p.t).toFixed(1)},${ax.my(p.v).toFixed(1)}`).join(' ')}"/>`;
    est.forEach(p => {
      const tip = esc(`${ly.name} · ${p.label} 折算≈${p.v}万`).replace(/'/g, '&#39;');
      seriesSvg += `<circle cx="${ax.mx(p.t).toFixed(1)}" cy="${ax.my(p.v).toFixed(1)}" r="3" fill="var(--card)" stroke="${color}" stroke-width="1.4" style="cursor:pointer" onclick="setReadout('${readoutId}','${tip}')" onmousemove="setReadout('${readoutId}','${tip}')"/>`;
    });
    if (real.length >= 2) seriesSvg += `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${real.map(p => `${ax.mx(p.t).toFixed(1)},${ax.my(p.v).toFixed(1)}`).join(' ')}"/>`;
    real.forEach((p, rIdx) => {
      const cx = ax.mx(p.t), cy = ax.my(p.v);
      const tip = esc(`${ly.name} · 实盘 ${p.label} · ${p.area}㎡ · ${p.v}万 (${p.unit}w/㎡)`).replace(/'/g, '&#39;');
      seriesSvg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.4" fill="${color}" stroke="#fff" stroke-width="1.5" style="cursor:pointer" onclick="setReadout('${readoutId}','${tip}')" onmousemove="setReadout('${readoutId}','${tip}')"/>`;
      if (rIdx === real.length - 1) seriesSvg += `<text x="${cx.toFixed(1)}" y="${(cy - 8).toFixed(1)}" text-anchor="${cx > w - 42 ? 'end' : 'middle'}" font-size="11" font-weight="700" fill="${color}">${p.v}万</text>`;
    });
  });
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;height:auto;display:block;">
    ${yGrid}<line x1="${ax.padL}" y1="${ax.padT}" x2="${ax.padL}" y2="${ax.padT+ax.ih}" stroke="var(--border)"/><line x1="${ax.padL}" y1="${ax.padT+ax.ih}" x2="${w-ax.padR}" y2="${ax.padT+ax.ih}" stroke="var(--border)"/>
    ${xTicks}${seriesSvg}
  </svg>`;
}
function renderTrendSVG(points, w=560, h=155) {
  if (!points || !points.length) return '';
  const padL=44, padR=24, padT=20, padB=28;
  const vals = points.map(p => Number(p.unit ?? p.val));
  const minV = Math.min(...vals) * 0.94, maxV = Math.max(...vals) * 1.05, span = (maxV - minV) || 1;
  const iw = w - padL - padR, ih = h - padT - padB;
  const coords = points.map((p, i) => ({
    x: points.length === 1 ? padL + iw/2 : padL + (iw * i / (points.length - 1)),
    y: padT + ih - ((Number(p.unit ?? p.val) - minV) / span) * ih,
    v: Number(p.unit ?? p.val), label: p.period ?? p.date
  }));
  const poly = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const dots = coords.map(c => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="#2563eb" stroke="#fff" stroke-width="1.5"/><text x="${c.x.toFixed(1)}" y="${(c.y-8).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text)">${c.v >= 100 ? c.v : c.v.toFixed(2)+'w'}</text><text x="${c.x.toFixed(1)}" y="${h-7}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${esc(c.label)}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;height:auto;display:block;"><line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT+ih}" stroke="var(--border)"/><line x1="${padL}" y1="${padT+ih}" x2="${w-padR}" y2="${padT+ih}" stroke="var(--border)"/><polyline fill="none" stroke="#2563eb" stroke-width="2.4" points="${poly}"/>${dots}</svg>`;
}
function renderLayoutTrendCard(c, ly, idx, prefix, showCompName) {
  const color = CHART_COLORS[idx % CHART_COLORS.length];
  const ts = ly.total_summary || {};
  const rid = `ro_${prefix}_${idx}`;
  const badge = ly.ensuite ? '<span class="badge b-ok">✅主卧独卫</span>' : '<span class="badge b-danger">⚠️单卫</span>';
  const chg = ts.chg_pct_vs_2024;
  const chgHtml = chg !== null && chg !== undefined ? `<span class="badge ${chg <= 0 ? 'b-dist' : 'b-warn'}">${chg > 0 ? '+' : ''}${chg}%</span>` : '';
  const priceMain = ts.real_min !== null && ts.real_max !== null ? (ts.real_min === ts.real_max ? `${ts.real_min}万` : `${ts.real_min}–${ts.real_max}万`) : esc(ly.price);
  const subTitle = showCompName ? `${esc(c.district)}·${esc(c.sector)} ｜ <strong>${esc(c.name)}</strong>` : `代表 ${ly.rep_area}㎡ ｜ ${esc(ly.price)}`;
  const latestTxt = ts.latest_total ? `最新(${esc(ts.latest_period)}): ${ts.latest_total}万 · ${ts.deal_count ? ts.deal_count + '套实盘' : '3年折算参考'} · 点圆点看详情` : '点圆点看详情';
  return `<div class="ly-card"><div class="ly-top"><div><div class="ly-title">${esc(ly.name)}</div><div class="ly-sub">${subTitle} ${badge} ${chgHtml}</div></div><div class="ly-stats"><div class="ly-price">${priceMain}</div><div class="ly-sub">${ts.deal_count || 0}套实盘</div></div></div><div class="ly-legend"><span><i class="dot-sw" style="background:${color}"></i>实盘成交总价</span><span><i class="dash-sw"></i>近3年×${ly.rep_area}㎡折算</span></div>${renderLayoutTotalSVG(ly, color, rid)}<div class="chart-readout" id="${rid}">${esc(latestTxt)}</div></div>`;
}
window.setCompChartMode = function (cid, mode) {
  const c = D.compounds.find(x => x.id === cid);
  if (!c) return;
  document.getElementById(`c1-btnt-${cid}`)?.classList.toggle('active', mode === 'total');
  document.getElementById(`c1-btnu-${cid}`)?.classList.toggle('active', mode === 'unit');
  const box = document.getElementById(`c1-chart-${cid}`);
  if (!box) return;
  if (mode === 'unit') {
    box.innerHTML = renderTrendSVG(c.trend_3y);
  } else {
    const rid = `c1-ro-${cid}`;
    const legend = (c.layouts || []).map((ly, i) => `<span><i class="dot-sw" style="background:${CHART_COLORS[i%CHART_COLORS.length]}"></i>${esc(ly.name)}(${ly.deal_trend.length})</span>`).join('');
    box.innerHTML = `<div class="ly-legend">${legend}</div>${renderCompoundOverlayTotalSVG(c, rid)}<div class="chart-readout" id="${rid}">实线=真实成交(万) · 虚线=3年折算 · 点击圆点看详情</div>`;
  }
};
window.toggleAllComps = function () {
  allExpanded = !allExpanded;
  document.querySelectorAll('.comp-card').forEach(el => el.classList.toggle('open', allExpanded));
  document.getElementById('btn-toggle-all').textContent = allExpanded ? '收起全部' : '展开全部';
};
function matchesBudget(c, b) {
  if (b === 'ALL') return true;
  const nums = ((c.budget_band + ' ' + c.sample_price_range).match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(n => n >= 80 && n <= 600);
  if (!nums.length) return true;
  const lo = Math.min(...nums), hi = Math.max(...nums);
  if (b === '200-300') return hi >= 195 && lo <= 305;
  if (b === '300-400') return hi >= 295 && lo <= 405;
  if (b === '400-500') return hi >= 385 && lo <= 510;
  return true;
}
function renderCompounds() {
  const kw = compState.kw.trim().toLowerCase();
  const list = D.compounds.filter(c => {
    if (compState.dist !== 'ALL' && c.district !== compState.dist) return false;
    if (!matchesBudget(c, compState.budget)) return false;
    const isWarn = c.dual_bath_status.includes('⚠️') || c.dual_bath_status.includes('核');
    const hasFp = (c.media || []).some(m => m.kind === 'floorplan');
    if (compState.bath === 'PURE' && isWarn) return false;
    if (compState.bath === 'WARN' && !isWarn) return false;
    if (compState.bath === 'FLOORPLAN' && !hasFp) return false;
    if (kw && ![c.name, c.district, c.sector, c.school, c.sound_owner, c.environment, c.pitfalls, ...(c.aliases||[])].join(' ').toLowerCase().includes(kw)) return false;
    return true;
  });
  document.getElementById('comp-counter').textContent = `匹配 ${list.length} / ${D.compounds.length} 盘（点开任意卡片看分户型总价图、户型实图、业主口碑与成交表）`;
  document.getElementById('comp-list').innerHTML = list.map(c => {
    const hasFp = (c.media || []).some(m => m.kind === 'floorplan');
    const isWarn = c.dual_bath_status.includes('⚠️');
    const badge = isWarn ? '<span class="badge b-warn">⚠️需严审</span>' : '<span class="badge b-ok">✅双卫独卫</span>';
    const fpBadge = hasFp ? '<span class="badge b-dist">📐户型图</span>' : '';
    const trStr = (c.trend_3y || []).map(t => `${esc(t.period)} <strong>${t.unit.toFixed(2)}w</strong>`).join(' → ');
    const overlayLegend = (c.layouts || []).map((ly, i) => `<span><i class="dot-sw" style="background:${CHART_COLORS[i%CHART_COLORS.length]}"></i>${esc(ly.name)}(${(ly.deal_trend||[]).length})</span>`).join('');
    const lyCards = (c.layouts || []).map((ly, i) => renderLayoutTrendCard(c, ly, i, c.id, false)).join('');
    const dealsHtml = (c.matched_deals || []).map(d => `<tr><td>${esc(d.date)}</td><td>${esc(d.layout)}</td><td>${d.area_sqm}</td><td><strong>${d.unit_wan}w</strong></td><td><strong>${d.total_wan}w</strong></td><td>${esc(d.note)} (${esc(d.source)})</td></tr>`).join('') || '<tr><td colspan="6" class="muted-text">暂无单套明细补充</td></tr>';
    const mediaHtml = (c.media || []).length ? `<div class="sec-title">4. 实勘户型图 / 噪音 / 环境实图（点击放大）</div><div class="media-grid">${c.media.map(m => `<div class="media-card" onclick="openLightbox('${m.path}','${esc(m.title)}')"><img src="${m.path}" alt="${esc(m.title)}" loading="lazy"/><div class="media-cap">${esc(m.title)}</div></div>`).join('')}</div>` : '';
    return `<article class="comp-card" id="card-${esc(c.id)}">
      <div class="comp-head" onclick="this.parentElement.classList.toggle('open')">
        <div class="comp-top">
          <div class="comp-title-wrap"><span class="badge b-dist">${esc(c.district)}·${esc(c.sector)}</span><span class="comp-name">${esc(c.name)}</span>${badge}${fpBadge}</div>
          <div><div class="price-main">${esc(c.budget_band.split('（')[0])}</div><div class="price-sub">2026实盘 ${esc(c.sample_unit_range)} · ${c.deal_count_sample}条</div></div>
        </div>
        <div class="text-xs muted-text">🔥 ${esc(c.rank_info)} ｜ 🏫 ${esc(c.school)}</div>
        <div class="trend-mini"><span>📉 ${trStr}</span><span style="color:var(--primary);font-weight:700">展开/收起 ▾</span></div>
        <div class="pitfall-bar"><strong>⚠️避坑：</strong>${esc(c.pitfalls)}</div>
      </div>
      <div class="comp-body">
        <div class="chart-head">
          <div class="sec-title" style="margin:0">1. 各户型总价走势总览</div>
          <div style="display:flex;gap:6px;"><button id="c1-btnt-${esc(c.id)}" class="chip active" type="button" onclick="setCompChartMode('${esc(c.id)}','total')">分户型总价</button><button id="c1-btnu-${esc(c.id)}" class="chip" type="button" onclick="setCompChartMode('${esc(c.id)}','unit')">单价走势</button></div>
        </div>
        <div id="c1-chart-${esc(c.id)}" class="svg-wrap"><div class="ly-legend">${overlayLegend}</div>${renderCompoundOverlayTotalSVG(c, `c1-ro-${c.id}`)}<div class="chart-readout" id="c1-ro-${esc(c.id)}">实线=真实成交(万) · 虚线=3年折算 · 点击圆点看详情</div></div>
        <div class="sec-title">2. 每个户型独立总价趋势图（共${(c.layouts||[]).length}个）</div>
        <div class="layout-trend-grid">${lyCards}</div>
        <div class="sec-title">3. 四大居住维度与业主实评</div>
        <div class="eval-grid">
          <div class="eval-box"><div class="eval-k">🌳 小区环境与物业</div>${esc(c.environment)}</div>
          <div class="eval-box"><div class="eval-k">🚇 地铁/商业/医疗</div>${esc(c.amenities)}</div>
          <div class="eval-box"><div class="eval-k">🏫 对口学区</div>${esc(c.school)}</div>
          <div class="eval-box"><div class="eval-k">🔇 隔音与业主评价</div>${esc(c.sound_owner)}</div>
        </div>
        <div class="pros-cons">
          <div class="pc-box pc-pro"><strong>✅ 优点</strong><ul>${c.pros.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
          <div class="pc-box pc-con"><strong>❌ 短板</strong><ul>${c.cons.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        </div>
        ${mediaHtml}
        <div class="sec-title">5. 本小区实盘成交明细</div>
        <div class="tbl-wrap"><table><thead><tr><th>日期</th><th>户型</th><th>面积</th><th>单价</th><th>总价</th><th>备注来源</th></tr></thead><tbody>${dealsHtml}</tbody></table></div>
      </div>
    </article>`;
  }).join('');
}
function renderWall() {
  const kw = ltState.kw.trim().toLowerCase();
  const cards = [];
  D.compounds.forEach(c => {
    if (ltState.dist !== 'ALL' && c.district !== ltState.dist) return;
    (c.layouts || []).forEach((ly, idx) => {
      if (ltState.mode === 'ENSUITE' && !ly.ensuite) return;
      if (ltState.mode === 'REAL2' && (!ly.deal_trend || ly.deal_trend.length < 2)) return;
      if (kw && !`${c.district} ${c.sector} ${c.name} ${ly.name} ${ly.area}`.toLowerCase().includes(kw)) return;
      cards.push(renderLayoutTrendCard(c, ly, idx, `wall_${c.id}`, true));
    });
  });
  document.getElementById('lt-counter').textContent = `当前展示 ${cards.length} 个户型独立总价趋势图`;
  document.getElementById('all-layout-trends-grid').innerHTML = cards.join('') || '<div class="muted-text">无匹配户型</div>';
}
function renderMacroAndRankings(rankDist='吴中区') {
  const bkMap = Object.fromEntries(D.macro_trends.beike_district_change.districts.map(x => [x.district, x]));
  document.getElementById('district-summary-table').innerHTML = `<table><thead><tr><th>大区</th><th>深研盘</th><th>实盘(200-500w)</th><th>样本均单价</th><th>均总价</th><th>贝壳3年</th><th>贝壳5年</th></tr></thead><tbody>${D.meta.districts.map(dist => {
    const ds = D.district_summary[dist], bk = bkMap[dist];
    return `<tr><td><strong>${dist}</strong></td><td>${ds.core_compound_count}</td><td>${ds.verified_deals_count}(${ds.deals_200_500_count})</td><td><strong>${ds.avg_unit_200_500_wan}w</strong></td><td>${ds.avg_total_200_500_wan}w</td><td>${bk.chg_3y !== null ? bk.chg_3y+'%' : '-'}</td><td>${bk.chg_5y !== null ? bk.chg_5y+'%' : '-'}</td></tr>`;
  }).join('')}</tbody></table>`;
  const ice = D.macro_trends.iceberg_citywide_index;
  document.getElementById('iceberg-chart-wrap').innerHTML = renderTrendSVG(ice.points, 640, 170);
  document.getElementById('iceberg-img-wrap').innerHTML = `<div class="media-card" style="max-width:300px" onclick="openLightbox('${ice.img}','苏州冰山成交指数原图')"><img src="${ice.img}" alt="冰山指数原图"/><div class="media-cap">点击放大：${esc(ice.source)}</div></div>`;
  const rList = D.rankings_1_7m[rankDist] || [];
  document.getElementById('ranking-table').innerHTML = `<table><thead><tr><th>#</th><th>小区</th><th>板块</th><th>7月</th><th>均价</th><th>1-7月</th><th>200-500w评估</th></tr></thead><tbody>${rList.map(r => `<tr><td><strong>${r.rank}</strong></td><td><strong>${esc(r.name)}</strong></td><td>${esc(r.sector)}</td><td>${r.jul_deals}套</td><td><strong>${r.jul_avg}w</strong></td><td>${r.cum_1_7m ?? '-'}</td><td>${esc(r.fit_200_500)}</td></tr>`).join('')}</tbody></table>`;
}
function renderDeals() {
  const kw = dealState.kw.trim().toLowerCase();
  const rows = D.deals.filter(d => {
    if (dealState.dist !== 'ALL' && d.district !== dealState.dist) return false;
    if (dealState.budget === '200-500' && !d.in_budget_200_500) return false;
    if (kw && !`${d.date} ${d.district} ${d.sector} ${d.compound} ${d.layout} ${d.note}`.toLowerCase().includes(kw)) return false;
    return true;
  });
  document.getElementById('deal-counter').textContent = `当前 ${rows.length} 条纯实盘成交明细（不含挂牌价）`;
  document.getElementById('deals-table-wrap').innerHTML = `<table><thead><tr><th>日期</th><th>区·板块</th><th>小区</th><th>户型</th><th>面积</th><th>单价</th><th>总价</th><th>备注来源</th></tr></thead><tbody>${rows.map(d => `<tr><td>${esc(d.date)}</td><td>${esc(d.district)}·${esc(d.sector)}</td><td><strong>${esc(d.compound)}</strong></td><td>${esc(d.layout)}</td><td>${d.area_sqm}</td><td>${d.unit_wan}w</td><td><strong>${d.total_wan}w</strong></td><td>${esc(d.note)} (${esc(d.source)})</td></tr>`).join('')}</tbody></table>`;
}
function renderNewBuilds(nDist='ALL') {
  const rows = D.new_builds.filter(n => nDist === 'ALL' || n.district === nDist);
  document.getElementById('newbuilds-table-wrap').innerHTML = `<table><thead><tr><th>区·板块</th><th>新房案名</th><th>周期</th><th>均㎡</th><th>单价</th><th>均总价</th><th>主力双卫与亮点</th></tr></thead><tbody>${rows.map(n => `<tr><td>${esc(n.district)}·${esc(n.sector)}</td><td><strong>${esc(n.name)}</strong></td><td>${esc(n.period)}</td><td>${n.avg_area}</td><td>${n.unit_wan}w</td><td><strong>${n.total_wan}w</strong></td><td>${esc(n.main_layouts)} ｜ ${esc(n.highlight)}</td></tr>`).join('')}</tbody></table>`;
}
window.switchTab = function (tab) {
  document.querySelectorAll('.nav-tab, .bottom-item').forEach(el => el.classList.toggle('active', el.dataset.tab === tab));
  ['comps', 'walls', 'deals', 'newbuilds'].forEach(t => document.getElementById(`tab-${t}`)?.classList.toggle('hidden', t !== tab));
  window.scrollTo({ top: 0, behavior: 'instant' });
};
window.toggleTheme = function () {
  const dark = document.body.dataset.theme === 'dark';
  document.body.dataset.theme = dark ? 'light' : 'dark';
  localStorage.setItem('sz4_theme', document.body.dataset.theme);
  document.getElementById('theme-btn').textContent = dark ? '🌙' : '☀️';
};
window.openLightbox = function (src, cap) {
  document.getElementById('lb-img').src = src;
  document.getElementById('lb-caption').textContent = cap;
  document.getElementById('lb-stage').classList.remove('zoomed');
  document.getElementById('lightbox').classList.add('open');
};
window.closeLightbox = function () { document.getElementById('lightbox').classList.remove('open'); };
window.toggleLightboxZoom = function () { document.getElementById('lb-stage').classList.toggle('zoomed'); };
window.onCompKw = function (v) { compState.kw = v; renderCompounds(); };
window.onLtKw = function (v) { ltState.kw = v; renderWall(); };
window.onDealKw = function (v) { dealState.kw = v; renderDeals(); };
window.triggerInstall = function () {
  if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; return; }
  alert('Android Chrome/Edge：点浏览器右上角菜单 ->「安装应用」或「添加到主屏幕」，即可作为独立App全屏离线使用。');
};
window.applySwUpdate = function () {
  if (waitingSw) waitingSw.postMessage({ type: 'SKIP_WAITING' });
  window.location.reload();
};
function bindChipGroup(id, cb) {
  document.getElementById(id)?.addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    document.querySelectorAll(`#${id} .chip`).forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    cb(b.dataset.val);
  });
}
async function init() {
  if (localStorage.getItem('sz4_theme') === 'dark') {
    document.body.dataset.theme = 'dark';
    document.getElementById('theme-btn').textContent = '☀️';
  }
  const resp = await fetch('./data/suzhou4.json');
  D = await resp.json();
  document.getElementById('loading-card').classList.add('hidden');
  document.getElementById('tab-comps').classList.remove('hidden');
  const m = D.meta;
  document.getElementById('cutoff-label').textContent = `43盘 · ${m.layouts_total}户型 · ${m.verified_deals_total}条实盘`;
  document.getElementById('hero-kpis').innerHTML = [
    { v: `${m.core_compounds_total}盘/${m.layouts_total}型`, k: '全部独立总价趋势' },
    { v: `${m.verified_deals_total}条`, k: `${m.deals_200_500_total}条200-500w` },
    { v: `${m.new_builds_total}个`, k: '隔离新房参照' },
    { v: `${m.xhs_images_collected}张`, k: '本地高清实勘图' },
  ].map(x => `<div class="kpi-box"><div class="kpi-v">${esc(x.v)}</div><div class="kpi-k">${esc(x.k)}</div></div>`).join('');

  bindChipGroup('f-dist', v => { compState.dist = v; renderCompounds(); });
  bindChipGroup('f-budget', v => { compState.budget = v; renderCompounds(); });
  bindChipGroup('f-bath', v => { compState.bath = v; renderCompounds(); });
  bindChipGroup('lt-dist', v => { ltState.dist = v; renderWall(); });
  bindChipGroup('lt-mode', v => { ltState.mode = v; renderWall(); });
  bindChipGroup('r-dist', v => renderMacroAndRankings(v));
  bindChipGroup('d-dist', v => { dealState.dist = v; renderDeals(); });
  bindChipGroup('d-budget', v => { dealState.budget = v; renderDeals(); });
  bindChipGroup('n-dist', v => renderNewBuilds(v));

  renderCompounds();
  renderWall();
  renderMacroAndRankings('吴中区');
  renderDeals();
  renderNewBuilds('ALL');
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          waitingSw = nw;
          document.getElementById('sw-toast')?.classList.remove('hidden');
        }
      });
    });
  }).catch(() => {});
}
init().catch(err => {
  window.__recordPwaError?.(err);
  document.getElementById('loading-card').textContent = '加载数据失败，请刷新重试：' + err;
});
