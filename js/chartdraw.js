// Desenarea graficelor (etapa 3, R1.3–R1.4).
// buildScene(data, { w, h, theme }) face o descriere comună (scena: dreptunghiuri, căi, puncte, texte),
// cu două ieșiri care desenează exact același lucru:
//   toSVG(scene)                 – pentru ecran (fiecare semn are data-s / data-i și un <title> cu valoarea);
//   drawCanvas(scene, canvas, k) – la rezoluția cerută, pentru PNG și PDF (rapoartele o folosesc așa, R10).
// data vine din charts.js (chartData), dar poate fi dată și direct (teste, rapoarte).
// Tipuri: coloane / bare (alăturate, stivuite, stivuite 100%), linie, arie, combinat (coloane + linie, a doua axă),
// plăcintă, inel, cifră-cheie; linia de tendință (punctată) pe coloane, linie, arie și combinat;
// dispersie (un punct pe înregistrare, bule, tendința cu R²) și histogramă (coloane lipite, suprapuse pe serii) – R11 G2;
// Pareto (coloane descrescătoare + % cumulat pe a doua axă, pragul de 80 %) și cascadă (pași, Total) – R11 G3;
// indicator (semicerc cu ac, țintă, benzi) și harta calendar (o zi = un pătrat, 5 nuanțe) – R11 G4.
import { fmtNum } from './format.js';

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
// Paleta pe categorii (ordinea e fixă: e cea verificată pentru daltoniști); varianta închisă e pentru
// fundalul aplicației, cea deschisă pentru hârtie (PDF, PNG pe alb).
export const PALETTES = {
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
};
// Harta calendar: o singură culoare în 5 trepte (de la puțin la mult), pentru fundalul închis și pentru alb
export const CAL_STEPS = {
  dark: ['#1f4a82', '#2766b3', '#3a86e0', '#6aaaf5', '#b3d4ff'],
  light: ['#d6e6fb', '#a3c8f5', '#5f9fe8', '#2a72d0', '#174f99'],
};
export const THEMES = {
  dark: { name: 'dark', bg: '#181b21', ink: '#e9ecf1', ink2: '#9aa3b1', grid: '#2a2f39', axis: '#4a5160', other: '#6b7280', up: '#53c556', down: '#ff7b7b', mid: '#e8b23a' },
  light: { name: 'light', bg: '#ffffff', ink: '#191919', ink2: '#666666', grid: '#e7e7e7', axis: '#c2c2c2', other: '#a3a3a3', up: '#006c10', down: '#c62828', mid: '#b77800' },
};
const PAD = 12, GAP = 2, BAR_MAX = 24, RADIUS = 4;

// ---- Text: măsurare (aceeași pentru SVG și canvas) și scurtare cu „…”
let mctx = null;
const MW = new Map();
export function textW(s, size = 12, weight = 400) {
  s = String(s);
  const k = `${weight}|${size}|${s}`;
  let w = MW.get(k);
  if (w == null) {
    if (!mctx) mctx = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('2d');
    mctx.font = `${weight} ${size}px ${FONT}`;
    w = mctx.measureText(s).width;
    if (MW.size > 4000) MW.clear();
    MW.set(k, w);
  }
  return w;
}
export function fitText(s, max, size = 12, weight = 400) {
  s = String(s ?? '');
  if (textW(s, size, weight) <= max) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (textW(s.slice(0, m).trimEnd() + '…', size, weight) <= max) lo = m; else hi = m - 1; }
  return lo ? s.slice(0, lo).trimEnd() + '…' : '';
}

// ---- Axe: diviziuni rotunde (1, 2, 5 × 10ⁿ) și format românesc
export function niceTicks(lo, hi, count = 5) {
  if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) { if (lo === 0) hi = 1; else if (lo > 0) lo = 0; else hi = 0; }
  const raw = (hi - lo) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const fix = v => +v.toFixed(dec);
  const min = fix(Math.floor(lo / step + 1e-9) * step), max = fix(Math.ceil(hi / step - 1e-9) * step);
  const ticks = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(fix(v));
  return { min, max, step, dec, ticks };
}
// scară logaritmică: puterile lui 10
export function logTicks(lo, hi) {
  const a = Math.floor(Math.log10(lo)), b = Math.max(a + 1, Math.ceil(Math.log10(hi)));
  const ticks = [];
  for (let e = a; e <= b; e++) ticks.push(10 ** e);
  return { min: ticks[0], max: ticks[ticks.length - 1], step: null, dec: Math.max(0, -a), ticks, log: true };
}
// 12.500 → „12,5 mii”; 1.500.000 → „1,5 mil.”
export function fmtCompact(v) {
  const a = Math.abs(v);
  for (const [n, u, one] of [[1e9, 'mld.', 'mld.'], [1e6, 'mil.', 'mil.'], [1e3, 'mii', 'mie']]) {
    if (a >= n) { const x = v / n; return `${fmtNum(x, null, 1)} ${Math.abs(x) === 1 ? one : u}`; }
  }
  return fmtNum(v, null, 2);
}
export function tickLabels(tk, unit = {}) {
  const big = Math.max(...tk.ticks.map(Math.abs)) >= 1e4;
  const pct = unit.pct ? ' %' : '';
  return tk.ticks.map(v => (big ? fmtCompact(v) : fmtNum(v, null, tk.log ? 6 : tk.dec)) + pct);
}

// ---- Culori
const lum = hex => {
  const c = hex.replace('#', '').match(/../g).map(x => parseInt(x, 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const inkOn = fill => (contrast(fill, '#ffffff') >= contrast(fill, '#0b0b0b') ? '#ffffff' : '#0b0b0b');
export function seriesColor(th, i, other) {
  if (other) return th.other;
  const p = PALETTES[th.name] || PALETTES.dark;
  return p[i % p.length];
}

// ---- Căi comune: M, L, ARC (centru, rază, unghiuri), Z
export function rectOps(x, y, w, h, [tl, tr, br, bl] = [0, 0, 0, 0]) {
  const P = Math.PI;
  const ops = [['M', x + tl, y], ['L', x + w - tr, y]];
  if (tr) ops.push(['ARC', x + w - tr, y + tr, tr, -P / 2, 0]);
  ops.push(['L', x + w, y + h - br]);
  if (br) ops.push(['ARC', x + w - br, y + h - br, br, 0, P / 2]);
  ops.push(['L', x + bl, y + h]);
  if (bl) ops.push(['ARC', x + bl, y + h - bl, bl, P / 2, P]);
  ops.push(['L', x, y + tl]);
  if (tl) ops.push(['ARC', x + tl, y + tl, tl, P, 1.5 * P]);
  ops.push(['Z']);
  return ops;
}
function sliceOps(cx, cy, r0, r1, a0, a1) {
  const ops = [['M', cx + r1 * Math.cos(a0), cy + r1 * Math.sin(a0)], ['ARC', cx, cy, r1, a0, a1]];
  if (r0 > 0) ops.push(['L', cx + r0 * Math.cos(a1), cy + r0 * Math.sin(a1)], ['ARC', cx, cy, r0, a1, a0, true]);
  else ops.push(['L', cx, cy]);
  ops.push(['Z']);
  return ops;
}

// ---- Scena
class Scene {
  constructor(w, h, th) { this.w = w; this.h = h; this.bg = th.bg; this.theme = th.name; this.items = []; this.hits = []; this.label = ''; }
  add(it) { this.items.push(it); return it; }
  text(x, y, t, o = {}) {
    if (!t) return null;
    return this.add({ k: 'text', x, y, t: String(t), size: o.size || 12, weight: o.weight || 400, fill: o.fill, anchor: o.anchor || 'start', ...(o.rot ? { rot: o.rot } : {}), ...(o.role ? { role: o.role } : {}) });
  }
  line(x1, y1, x2, y2, stroke, sw = 1, role) { return this.add({ k: 'line', x1, y1, x2, y2, stroke, sw, ...(role ? { role } : {}) }); }
  path(ops, o = {}) { return this.add({ k: 'path', ops, ...o }); }
  circle(cx, cy, r, o = {}) { return this.add({ k: 'circle', cx, cy, r, ...o }); }
}
const r1 = v => Math.round(v * 10) / 10;
const hasNum = v => typeof v === 'number' && isFinite(v);

// Antetul (titlu, subtitlu) și legenda; întoarce y-ul de sub ele.
function header(S, d, th, w) {
  let y = PAD;
  if (d.title) { S.text(PAD, y + 9, fitText(d.title, w - 2 * PAD, 15, 600), { size: 15, weight: 600, fill: th.ink, role: 'title' }); y += 22; }
  if (d.subtitle) { S.text(PAD, y + 7, fitText(d.subtitle, w - 2 * PAD, 12), { size: 12, fill: th.ink2, role: 'subtitle' }); y += 18; }
  return y + (y > PAD ? 4 : 0);
}
// Legendă pe rânduri: semn colorat + nume (textul rămâne în culoarea textului)
// Forma semnului: it.shape = 'box' (coloane, bare), 'line' (linie) sau 'dash' (tendință); implicit după `line`.
function legendFlow(S, items, x, y, maxW, th, line) {
  let cx = x, cy = y;
  for (const it of items) {
    const label = fitText(it.label, maxW - 16, 12);
    const iw = 16 + textW(label, 12);
    if (cx > x && cx + iw > x + maxW) { cx = x; cy += 18; }
    const op = it.off ? 0.3 : null;
    const shape = it.shape || (line ? 'line' : 'box');
    if (shape !== 'box') S.add({ k: 'line', x1: cx, y1: cy + 7, x2: cx + 12, y2: cy + 7, stroke: it.color, sw: 2, role: 'legend', s: it.s, ...(shape === 'dash' ? { dash: '3 2' } : {}), ...(op ? { op } : {}) });
    else S.path(rectOps(cx, cy + 2, 10, 10, [2, 2, 2, 2]), { fill: it.color, role: 'legend', s: it.s, ...(op ? { op } : {}) });
    S.text(cx + 16, cy + 7, label, { size: 12, fill: it.off ? th.ink2 : th.ink });
    // zona de atingere a elementului din legendă (mai mare decât semnul)
    if (it.s != null) S.hits.push({ kind: 'legend', s: it.s, x: cx - 4, y: cy - 4, w: iw + 8, h: 26 });
    cx += iw + 14;
  }
  return cy + 18 - y;
}
function legendHeight(items, maxW) {
  let cx = 0, rows = 1;
  for (const it of items) {
    const iw = 16 + textW(fitText(it.label, maxW - 16, 12), 12);
    if (cx > 0 && cx + iw > maxW) { cx = 0; rows++; }
    cx += iw + 14;
  }
  return rows * 18;
}

function message(S, th, txt, y) {
  S.text(S.w / 2, (y + S.h) / 2, txt, { size: 13, fill: th.ink2, anchor: 'middle', role: 'empty' });
}

// ---- Coloane, bare, linie, arie
function cartesian(S, d, th, top, bottom) {
  const W = S.w, horiz = d.type === 'bar', isLine = d.type === 'line' || d.type === 'area';
  const stacked = d.stack !== 'none' && ['column', 'bar', 'area'].includes(d.type);
  const pct = stacked && d.stack === 'percent';
  const nC = d.cats.length, nS = d.series.length;
  const val = (s, i) => { const v = d.series[s].values[i]; return hasNum(v) ? v : null; };
  // valorile stivuite (100%: împărțite la totalul categoriei; valorile negative nu intră)
  const stackVal = (s, i) => {
    let v = val(s, i);
    if (!pct) return v;
    let tot = 0;
    for (let k = 0; k < nS; k++) tot += Math.max(0, val(k, i) || 0);
    return v == null || v <= 0 || !tot ? null : (v / tot) * 100;
  };
  // Combinat: fiecare serie are forma ei (coloană / linie) și axa ei (stânga / a doua, din dreapta)
  const combo = d.type === 'combo' || d.type === 'pareto';
  const pareto = d.type === 'pareto', wfall = d.type === 'waterfall';
  // cascada: de unde pleacă și unde ajunge fiecare pas (Total pleacă de la zero)
  const steps = wfall ? (() => { let run = 0; return d.cats.map((c, i) => { const v = val(0, i) ?? 0; if (c.total) return { from: 0, to: v, v, total: true }; const from = run; run += v; return { from, to: run, v }; }); })() : null;
  const kindOf = s => (combo ? d.series[s].as || 'column' : isLine ? 'line' : 'column');
  let axis2 = combo && d.series.some(x => x.axis === 'y2') && d.series.some(x => x.axis !== 'y2');
  const axisOf = s => (axis2 && d.series[s].axis === 'y2' ? 2 : 1);
  const trends = (d.trends || []).map(tr => ({ ...tr, s: d.series.findIndex((x, k) => (x.ci ?? k) === tr.s) })).filter(tr => tr.s >= 0);
  // legenda (cu seriile ascunse, estompate: atinse, reapar); tendințele la sfârșit, punctate
  const legSrc = d.legendAll || d.series.map((s, i) => ({ label: s.label, ci: i, other: s.other, as: s.as }));
  const shapeOf = s => (combo ? (s.as === 'line' ? 'line' : 'box') : null);
  const wfColor = st => (st.total ? seriesColor(th, 0, false) : (st.v >= 0) === (d.upGood !== false) ? th.up : th.down);
  const legendItems = wfall && d.legend !== 'off' && nS
    ? [{ label: d.upGood !== false ? 'Creștere' : 'Creștere (rea)', color: d.upGood !== false ? th.up : th.down }, { label: 'Scădere', color: d.upGood !== false ? th.down : th.up }, { label: 'Total', color: seriesColor(th, 0, false) }]
    : (legSrc.length > 1 || trends.length) && d.legend !== 'off'
    ? [...legSrc.map(s => ({ label: s.label, s: s.ci, off: s.off, color: seriesColor(th, s.ci, s.other), shape: shapeOf(s) })),
      ...trends.map(tr => ({ label: tr.label, color: seriesColor(th, d.series[tr.s].ci ?? tr.s, false), shape: 'dash' }))]
    : [];
  if (legendItems.length) top += legendFlow(S, legendItems, PAD, top, W - 2 * PAD, th, isLine) + 6;
  // intervalul valorilor pe fiecare axă (cu tendințele, care pot ieși puțin din el)
  const range = ax0 => {
    let lo = Infinity, hi = -Infinity;
    const put = v => { if (v != null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } };
    if (steps && ax0 === 1) for (const st of steps) { put(st.from); put(st.to); }
    else for (let i = 0; i < nC; i++) {
      if (stacked) {
        let pos = 0, neg = 0;
        for (let s = 0; s < nS; s++) { const v = stackVal(s, i); if (v == null) continue; if (v > 0) pos += v; else neg += v; }
        hi = Math.max(hi, pos); lo = Math.min(lo, neg);
      } else for (let s = 0; s < nS; s++) if (axisOf(s) === ax0) put(val(s, i));
    }
    for (const tr of trends) if (axisOf(tr.s) === ax0) tr.values.forEach(put);
    return [lo, hi];
  };
  let [lo, hi] = range(1);
  if (lo === Infinity && axis2) { axis2 = false; [lo, hi] = range(1); } // a doua axă fără prima: rămâne una singură
  if (lo === Infinity) { message(S, th, nS ? 'Nu sunt valori de desenat.' : 'Atinge legenda ca să arăți o serie.', top); return; }
  const ax = d.axis || {};
  const bars = combo ? d.series.some((x, s) => kindOf(s) === 'column' && axisOf(s) === 1) : !isLine || d.type === 'area';
  const log = !!ax.log && !stacked && lo > 0;
  if (!log && (bars || ax.zero !== false)) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hasNum(ax.min) && !(bars && ax.min > 0) && (!log || ax.min > 0)) lo = ax.min;
  if (hasNum(ax.max) && ax.max > lo) hi = ax.max;
  if (pct) { lo = Math.min(lo, 0); hi = 100; }
  const unit = pct ? { pct: true } : d.unit || {};
  const fmt = pct ? v => fmtNum(v, 1) + ' %' : d.fmt || (v => fmtNum(v, null, 2));

  // etichetele de valori: „auto” = o singură serie, nestivuită, puține categorii (la Combinat, doar la cerere)
  const showLabels = d.labels === 'on' || (d.labels !== 'off' && !combo && !pareto && (isLine ? nS <= 4 : nS === 1 && !stacked && nC <= (horiz ? 20 : 12)));

  const valLen = horiz ? W - 2 * PAD : bottom - top;
  const tk = log ? logTicks(lo, hi) : niceTicks(lo, hi, Math.max(2, Math.min(6, Math.floor(valLen / (horiz ? 70 : 45)))));
  const tl = tickLabels(tk, unit);
  const tickW = Math.max(...tl.map(s => textW(s, 11)));
  const scaleOf = (a, b) => v => {
    if (log) { const L = Math.log10; return a + ((L(Math.max(v, tk.min)) - L(tk.min)) / (L(tk.max) - L(tk.min))) * (b - a); }
    return a + ((v - tk.min) / (tk.max - tk.min)) * (b - a);
  };
  const catLabels = d.cats.map(c => c.label);
  const fmtS = s => (axisOf(s) === 2 && d.fmt2 ? d.fmt2 : fmt);
  const tip = (s, i, v) => `${d.cats[i].label}${nS > 1 ? ' · ' + d.series[s].label : ''}: ${fmtS(s)(v)}`;

  if (horiz) {
    // ---- bare orizontale: categoriile în stânga, valorile jos
    const labW = Math.min(W * 0.38, Math.max(...catLabels.map(s => textW(s, 12)), 0));
    const left = PAD + labW + 8;
    const endW = showLabels ? Math.max(...d.series.flatMap((_, s) => d.cats.map((__, i) => { const v = val(s, i); return v == null ? 0 : textW(fmt(v), 11); }))) + 6 : 0;
    const right = W - PAD - Math.max(endW, textW(tl[tl.length - 1], 11) / 2);
    const plotB = bottom - 18;
    const x = scaleOf(left, right);
    const band = (plotB - top) / nC;
    for (let k = 0; k < tk.ticks.length; k++) {
      const gx = r1(x(tk.ticks[k]));
      S.line(gx, top, gx, plotB, tk.ticks[k] === 0 && !log ? th.axis : th.grid, 1, tk.ticks[k] === 0 ? 'baseline' : 'grid');
      S.text(gx, plotB + 10, tl[k], { size: 11, fill: th.ink2, anchor: k === 0 ? 'start' : 'middle', role: 'tick' });
    }
    const base = x(log ? tk.min : Math.max(tk.min, Math.min(0, tk.max)));
    const step = Math.max(1, Math.ceil(14 / band));
    d.cats.forEach((c, i) => { if (i % step === 0) S.text(left - 8, top + band * (i + 0.5), fitText(c.label, labW, 12), { size: 12, fill: th.ink, anchor: 'end', role: 'cat' }); });
    drawBars(S, d, th, { n: nC, nS, band, start: top, base, pos: x, stacked, stackVal, val, horiz: true, showLabels, fmt, tip });
    return;
  }

  // ---- vertical (coloane, linie, arie, combinat)
  // a doua axă (Combinat): diviziunile și formatul ei, în dreapta; fără linii de grilă proprii
  let tk2 = null, tl2 = [], y2 = null;
  if (axis2) {
    let [lo2, hi2] = pareto ? [0, 100] : range(2);
    if (d.series.some((x, s) => kindOf(s) === 'column' && axisOf(s) === 2) || ax.zero !== false) { lo2 = Math.min(lo2, 0); hi2 = Math.max(hi2, 0); }
    tk2 = pareto ? niceTicks(0, 100, 5) : niceTicks(lo2, hi2, Math.max(2, Math.min(6, Math.floor(valLen / 45))));
    tl2 = tickLabels(tk2, d.unit2 || {});
    // pe ecran îngust, cifrele axei a doua se scurtează („12,5 mii”)
    if (W < 420) tl2 = tk2.ticks.map(v => (Math.abs(v) >= 1e3 ? fmtCompact(v) : tl2[tk2.ticks.indexOf(v)]));
  }
  const left = PAD + tickW + 6;
  let endW = 0;
  if (isLine && showLabels) endW = Math.max(0, ...d.series.map((s, k) => { const v = lastVal(d, k); return v == null ? 0 : textW(fmt(v.v), 11); })) + 8;
  const right = W - PAD - (axis2 ? Math.max(...tl2.map(t => textW(t, 11))) + 6 : endW);
  const band = (right - left) / nC;
  // etichetele categoriilor: drepte dacă încap, altfel înclinate la 45°, din k în k dacă tot nu încap
  const fitted = catLabels.map(s => fitText(s, 96, 11));
  const maxL = Math.max(...fitted.map(s => textW(s, 11)), 0);
  const flat = maxL <= band - 4;
  const step = flat ? 1 : Math.max(1, Math.ceil(16 / band));
  const catH = flat ? 18 : Math.min(maxL * 0.71 + 12, (bottom - top) * 0.4);
  const plotB = bottom - catH;
  const anyBars = d.series.some((x, s) => kindOf(s) === 'column');
  const plotT = top + (showLabels && anyBars ? 14 : 6);
  const y = scaleOf(plotB, plotT);
  for (let k = 0; k < tk.ticks.length; k++) {
    const gy = r1(y(tk.ticks[k]));
    S.line(left, gy, right, gy, tk.ticks[k] === 0 && !log ? th.axis : th.grid, 1, tk.ticks[k] === 0 ? 'baseline' : 'grid');
    S.text(left - 6, gy, tl[k], { size: 11, fill: th.ink2, anchor: 'end', role: 'tick' });
  }
  if (axis2) {
    y2 = v => plotB + ((v - tk2.min) / (tk2.max - tk2.min)) * (plotT - plotB);
    for (let k = 0; k < tk2.ticks.length; k++) S.text(right + 6, r1(y2(tk2.ticks[k])), tl2[k], { size: 11, fill: th.ink2, anchor: 'start', role: 'tick2' });
  }
  if (lo >= 0 && !log && tk.min !== 0) S.line(left, plotB, right, plotB, th.axis, 1, 'baseline');
  d.cats.forEach((c, i) => {
    if (i % step) return;
    const cx = left + band * (i + 0.5);
    if (flat) S.text(cx, plotB + 10, fitted[i], { size: 11, fill: th.ink2, anchor: 'middle', role: 'cat' });
    else S.text(cx + 3, plotB + 8, fitText(catLabels[i], (catH - 10) / 0.71, 11), { size: 11, fill: th.ink2, anchor: 'end', rot: -45, role: 'cat' });
  });
  const base = y(log ? tk.min : Math.max(tk.min, Math.min(0, tk.max)));
  const base2 = axis2 ? y2(Math.max(tk2.min, Math.min(0, tk2.max))) : base;
  const yS = s => (axisOf(s) === 2 ? y2 : y), baseS = s => (axisOf(s) === 2 ? base2 : base);
  const xs = i => left + band * (i + 0.5);
  if (wfall) return waterfallBars(S, d, th, { steps, n: nC, band, left, y, showLabels, fmt, wfColor, plotT });
  // coloanele (toate, sau doar seriile-coloană la Combinat)
  const barIdx = d.series.map((x, s) => s).filter(s => kindOf(s) === 'column');
  if (barIdx.length) {
    const u = d.unit || {};
    const short = v => (u.prefix || '') + (Math.abs(v) >= 1e4 ? fmtCompact(v) : fmtNum(v, null, Math.abs(v) >= 100 ? 0 : 1)) + (u.suffix || '');
    const sub = combo ? { ...d, series: barIdx.map(s => d.series[s]) } : d;
    const m = k => barIdx[k];
    drawBars(S, sub, th, {
      n: nC, nS: barIdx.length, band, start: left, base, pos: y, stacked, horiz: false, showLabels,
      stackVal: (k, i) => stackVal(m(k), i), val: (k, i) => val(m(k), i), tip: (k, i, v) => tip(m(k), i, v), hist: d.type === 'histogram',
      fmt, short: combo ? null : short, ...(pareto && d.pareto ? { opOf: (k, i) => (i >= d.pareto.k ? 0.4 : null) } : {}), ...(combo ? { posS: k => yS(m(k)), baseS: k => baseS(m(k)), fmtS: k => fmtS(m(k)) } : {}),
    });
  }
  // liniile (și ariile)
  const ends = [];
  const lineIdx = d.series.map((x, s) => s).filter(s => kindOf(s) === 'line');
  const acc = new Array(nC).fill(0);
  for (const s of lineIdx) {
    const color = seriesColor(th, d.series[s].ci ?? s, d.series[s].other);
    const yy = yS(s);
    const pts = d.cats.map((_, i) => {
      const v = stacked ? stackVal(s, i) ?? 0 : val(s, i);
      if (v == null) return null;
      const b = stacked ? acc[i] : null;
      if (stacked) acc[i] += v;
      return { x: xs(i), y: yy(stacked ? acc[i] : v), b: stacked ? yy(b) : baseS(s), v: stacked && !pct ? val(s, i) : v, i };
    });
    // porțiunile fără goluri
    const runs = [];
    let cur = [];
    for (const p of pts) { if (p) cur.push(p); else if (cur.length) { runs.push(cur); cur = []; } }
    if (cur.length) runs.push(cur);
    for (const run of runs) {
      if (d.type === 'area') {
        const ops = run.map((p, k) => [k ? 'L' : 'M', r1(p.x), r1(p.y)]);
        for (let k = run.length - 1; k >= 0; k--) ops.push(['L', r1(run[k].x), r1(run[k].b)]);
        ops.push(['Z']);
        S.path(ops, { fill: color, op: stacked ? 0.3 : 0.12, role: 'area', s: d.series[s].ci ?? s });
      }
      if (run.length > 1) S.path(run.map((p, k) => [k ? 'L' : 'M', r1(p.x), r1(p.y)]), { stroke: color, sw: 2, role: 'line', s: d.series[s].ci ?? s });
    }
    const marks = nC <= 24;
    pts.forEach((p, k) => {
      if (!p) return;
      const last = !pts.slice(k + 1).some(Boolean);
      const lone = !pts[k - 1] && !pts[k + 1];
      if (marks || last || lone) S.circle(r1(p.x), r1(p.y), 4, { fill: color, stroke: th.bg, sw: 2, role: 'point', s: d.series[s].ci ?? s, i: p.i, tip: tip(s, p.i, p.v) });
      if (last && showLabels) ends.push({ x: p.x + 8, y: p.y, t: fmtS(s)(p.v) });
    });
  }
  // Pareto: pragul de 80 % pe a doua axă, punctat
  if (pareto && y2 && d.pareto) {
    const gy = r1(y2(d.pareto.cut));
    S.add({ k: 'line', x1: left, y1: gy, x2: right, y2: gy, stroke: th.ink2, sw: 1, dash: '4 4', role: 'threshold' });
  }
  // valoarea la capătul liniilor; dacă etichetele s-ar suprapune, rămân legenda și valorile din atingere
  ends.sort((a, b) => a.y - b.y);
  if (!axis2 && ends.every((e, k) => !k || e.y - ends[k - 1].y >= 14)) for (const e of ends) S.text(e.x, e.y, e.t, { size: 11, fill: th.ink, role: 'value' });
  // liniile de tendință: punctate, în culoarea seriei, pe axa ei
  for (const tr of trends) {
    const color = seriesColor(th, d.series[tr.s].ci ?? tr.s, false), yy = yS(tr.s);
    let run = [];
    const flush = () => { if (run.length > 1) S.path(run.map((p, k) => [k ? 'L' : 'M', r1(p[0]), r1(p[1])]), { stroke: color, sw: 2, dash: '6 4', role: 'trend', s: d.series[tr.s].ci ?? tr.s }); run = []; };
    tr.values.forEach((v, i) => { if (v == null) flush(); else run.push([xs(i), yy(v)]); });
    flush();
  }
}

// ---- Axa timpului (dispersie): diviziunile la început de an, de lună (din k în k) sau la zile întregi.
// lo, hi = zile de la 1970 -> { min, max, ticks, labels }
const LUNI_S = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sep.', 'oct.', 'nov.', 'dec.'];
export function dateTicks(lo, hi, maxCount = 6) {
  const DAY = 864e5, dt = d => new Date(d * DAY);
  const span = Math.max(1, hi - lo), padd = span * 0.03;
  const min = lo - padd, max = hi + padd;
  const ticks = [], labels = [];
  const y0 = dt(min).getUTCFullYear(), y1 = dt(max).getUTCFullYear();
  if (span > 365 * 2.5) {
    const step = Math.max(1, Math.ceil((y1 - y0 + 1) / maxCount));
    for (let y = y0; y <= y1 + 1; y++) { const d = Date.UTC(y, 0, 1) / DAY; if (d >= min && d <= max && (y - y0) % step === 0) { ticks.push(d); labels.push(String(y)); } }
  } else if (span > 45) {
    const months = (y1 - y0) * 12 + dt(max).getUTCMonth() - dt(min).getUTCMonth() + 1;
    const step = [1, 2, 3, 4, 6, 12].find(k => months / k <= maxCount) || 12;
    for (let y = y0; y <= y1; y++) for (let m = 0; m < 12; m++) {
      if ((y * 12 + m) % step) continue;
      const d = Date.UTC(y, m, 1) / DAY;
      if (d >= min && d <= max) { ticks.push(d); labels.push(m === 0 || !labels.length ? `${LUNI_S[m]} ${y}` : LUNI_S[m]); }
    }
  } else {
    const step = Math.max(1, Math.ceil(span / maxCount));
    for (let d = Math.ceil(min); d <= max; d++) if (d % step === 0) { const x = dt(d); ticks.push(d); labels.push(`${String(x.getUTCDate()).padStart(2, '0')}.${String(x.getUTCMonth() + 1).padStart(2, '0')}`); }
  }
  return { min, max, ticks, labels };
}

// ---- Dispersie: axa X (număr sau dată) și axa Y, un punct pe înregistrare; bulele după al treilea câmp;
// culoarea după serie; peste SCATTER_DENSE puncte, puncte mici și transparente; tendința liniară cu R².
const DENSE = 3000;
function scatter(S, d, th, top, bottom, hidden) {
  const W = S.w;
  const pts = d.points.filter(p => !hidden.has(p.s));
  const legSrc = d.legendAll || [];
  const r2 = d.fit ? 'R² = ' + fmtNum(d.fit.r2, 2) : '';
  const legendItems = d.legend !== 'off' && (legSrc.length > 1 || d.fit)
    ? [...(legSrc.length > 1 ? legSrc.map(s => ({ label: s.label, s: s.ci, off: s.off, color: seriesColor(th, s.ci, s.other) })) : []),
      ...(d.fit ? [{ label: `Tendință (liniară), ${r2}`, color: th.ink2, shape: 'dash' }] : [])]
    : [];
  if (legendItems.length) top += legendFlow(S, legendItems, PAD, top, W - 2 * PAD, th, false) + 6;
  if (!pts.length) { message(S, th, 'Atinge legenda ca să arăți o serie.', top); return; }
  let xlo = Infinity, xhi = -Infinity, ylo = Infinity, yhi = -Infinity, zmax = 0;
  for (const p of pts) {
    if (p.x < xlo) xlo = p.x; if (p.x > xhi) xhi = p.x; if (p.y < ylo) ylo = p.y; if (p.y > yhi) yhi = p.y;
    if (p.z > zmax) zmax = p.z;
  }
  const ax = d.axis || {};
  if (ax.zero !== false) { ylo = Math.min(ylo, 0); yhi = Math.max(yhi, 0); }
  if (hasNum(ax.min)) ylo = ax.min;
  if (hasNum(ax.max) && ax.max > ylo) yhi = ax.max;
  const valLen = bottom - top;
  const tk = niceTicks(ylo, yhi, Math.max(2, Math.min(6, Math.floor(valLen / 45))));
  const tl = tickLabels(tk, d.unit || {});
  const left = PAD + Math.max(...tl.map(s => textW(s, 11))) + 6;
  // axa X: la date, diviziunile sunt zile întregi, scrise ca date
  const right0 = W - PAD;
  if (xlo === xhi) { xlo -= 1; xhi += 1; }
  const xcount = Math.max(2, Math.min(7, Math.floor((right0 - left) / (d.xDate ? 70 : 80))));
  // numerele: diviziuni rotunde, fără să pornească neapărat de la zero; datele: început de an / lună / zile
  const tx = d.xDate ? dateTicks(xlo, xhi, xcount) : niceTicks(xlo - (xhi - xlo) * 0.02, xhi + (xhi - xlo) * 0.02, xcount);
  const xl = d.xDate ? tx.labels : tx.ticks.map(v => (Math.abs(v) >= 1e4 ? fmtCompact(v) : fmtNum(v, null, tx.dec)));
  const right = right0 - Math.max(0, textW(xl[xl.length - 1] || '', 11) / 2 - 4);
  const plotB = bottom - 32, plotT = top + 6;
  const X = v => left + ((v - tx.min) / (tx.max - tx.min)) * (right - left);
  const Y = v => plotB + ((v - tk.min) / (tk.max - tk.min)) * (plotT - plotB);
  for (let k = 0; k < tk.ticks.length; k++) {
    const gy = r1(Y(tk.ticks[k]));
    S.line(left, gy, right, gy, tk.ticks[k] === 0 ? th.axis : th.grid, 1, tk.ticks[k] === 0 ? 'baseline' : 'grid');
    S.text(left - 6, gy, tl[k], { size: 11, fill: th.ink2, anchor: 'end', role: 'tick' });
  }
  if (tk.min !== 0) S.line(left, plotB, right, plotB, th.axis, 1, 'baseline');
  // diviziunile axei X: din k în k dacă textele nu încap
  const xw = Math.max(0, ...xl.map(s => textW(s, 11))) + 8, xstep = Math.max(1, Math.ceil(xw / ((right - left) / Math.max(1, tx.ticks.length))));
  tx.ticks.forEach((v, k) => {
    const gx = r1(X(v));
    S.line(gx, plotT, gx, plotB, th.grid, 1, 'gridx');
    if (k % xstep === 0) S.text(gx, plotB + 10, xl[k], { size: 11, fill: th.ink2, anchor: 'middle', role: 'tickx' });
  });
  if (d.xName) S.text((left + right) / 2, plotB + 25, fitText(d.xName, right - left, 11), { size: 11, fill: th.ink2, anchor: 'middle', role: 'xname' });
  const dense = pts.length > DENSE;
  // bulele: cea mai mare are 6–18 px, mai mică dacă sunt multe puncte
  const zR = Math.max(6, Math.min(18, 18 * Math.sqrt(40 / Math.max(1, pts.length))));
  const rOf = p => (d.sizeName ? (zmax > 0 && p.z > 0 ? 2.5 + (zR - 2.5) * Math.sqrt(p.z / zmax) : 2.5) : dense ? 2 : 4);
  const op = dense ? 0.45 : d.sizeName ? 0.6 : null;
  // bulele mari întâi, ca cele mici să rămână deasupra (și atingibile)
  const order = d.sizeName ? d.points.map((p, i) => i).filter(i => !hidden.has(d.points[i].s)).sort((a, b) => (d.points[b].z || 0) - (d.points[a].z || 0)) : d.points.map((p, i) => i).filter(i => !hidden.has(d.points[i].s));
  for (const i of order) {
    const p = d.points[i];
    const tipTxt = `${p.label ? p.label + ': ' : ''}${d.xName} ${d.fmtX(p.x)}, ${d.yName} ${d.fmt(p.y)}${d.sizeName && p.z != null ? `, ${d.sizeName} ${fmtNum(p.z, null, 2)}` : ''}`;
    S.circle(r1(X(p.x)), r1(Y(p.y)), r1(rOf(p)), { fill: seriesColor(th, p.s, d.series.find(x => x.ci === p.s)?.other), ...(op != null ? { op } : {}), ...(dense ? {} : { stroke: th.bg, sw: d.sizeName ? 1 : 1.5 }), role: 'point', s: p.s, i, tip: tipTxt });
  }
  if (d.fit) {
    const f = d.fit, x0 = tx.min, x1 = tx.max;
    // dreapta tăiată la marginile zonei graficului
    const clipY = v => Math.max(tk.min, Math.min(tk.max, v));
    const ya = f.a + f.b * Math.max(xlo, x0), yb = f.a + f.b * Math.min(xhi, x1);
    S.path([['M', r1(X(Math.max(xlo, x0))), r1(Y(clipY(ya)))], ['L', r1(X(Math.min(xhi, x1))), r1(Y(clipY(yb)))]], { stroke: th.ink2, sw: 2, dash: '6 4', role: 'trend' });
    // R² stă în legendă; fără legendă, în colțul graficului
    if (!legendItems.length) S.text(right - 4, plotT + 8, r2, { size: 11, fill: th.ink2, anchor: 'end', role: 'r2' });
  }
}

// ---- Cascadă: fiecare pas e o bară de la totalul de dinainte la cel nou; liniile subțiri leagă pașii; Total pleacă de la zero
function waterfallBars(S, d, th, o) {
  const { steps, n, band, left, y, showLabels, fmt, wfColor } = o;
  const thick = Math.min(BAR_MAX * 1.5, band * 0.7);
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v)).replace(/^-/, '');
  for (let i = 0; i < n; i++) {
    const st = steps[i], c0 = left + band * i + (band - thick) / 2;
    const a = y(st.from), b = y(st.to), top = Math.min(a, b), L = Math.max(1, Math.abs(b - a));
    const color = wfColor(st);
    const tipTxt = st.total ? `${d.cats[i].label}: ${fmt(st.to)}` : `${d.cats[i].label}: ${sign(st.v)} (ajunge la ${fmt(st.to)})`;
    S.path(rectOps(r1(c0), r1(top), r1(thick), r1(L), st.total ? [RADIUS, RADIUS, 0, 0] : [2, 2, 2, 2].map(r => Math.min(r, L / 2))), { fill: color, role: st.total ? 'total' : 'bar', s: 0, i, tip: tipTxt, ...(st.total ? {} : { dir: st.v >= 0 ? 'up' : 'down' }) });
    // legătura cu pasul următor, la nivelul atins
    if (i < n - 1 && !steps[i + 1].total) S.line(r1(c0 + thick), r1(b), r1(left + band * (i + 1) + (band - thick) / 2), r1(b), th.axis, 1, 'connector');
    if (i < n - 1 && steps[i + 1].total) S.add({ k: 'line', x1: r1(c0 + thick), y1: r1(b), x2: r1(left + band * (i + 1) + (band - thick) / 2), y2: r1(b), stroke: th.axis, sw: 1, dash: '2 3', role: 'connector' });
    if (showLabels) {
      const txt = st.total ? fmt(st.to) : sign(st.v);
      if (textW(txt, 11) <= band - 2) S.text(c0 + thick / 2, st.v < 0 && !st.total ? top + L + 9 : top - 8, txt, { size: 11, fill: th.ink, anchor: 'middle', role: 'value' });
    }
  }
}

function lastVal(d, s) {
  const vs = d.series[s].values;
  for (let i = vs.length - 1; i >= 0; i--) if (hasNum(vs[i])) return { v: vs[i], i };
  return null;
}

// Bare și coloane: alăturate (cel mult 24 px fiecare, 2 px între ele) sau stivuite (2 px între segmente);
// capătul de valoare e rotunjit (4 px), cel de la axă rămâne drept.
function drawBars(S, d, th, o) {
  const { n, nS, band, start, base, pos, stacked, stackVal, val, horiz, showLabels, fmt, tip } = o;
  const corners = (neg, r) => (horiz ? (neg ? [r, 0, 0, r] : [0, r, r, 0]) : neg ? [0, 0, r, r] : [r, r, 0, 0]);
  const rect = (c0, len0, len1, thick, color, r, s, i, v) => {
    // c0 = început pe axa categoriilor; len0 → len1 pe axa valorilor (pixeli)
    const a = Math.min(len0, len1), L = Math.abs(len1 - len0);
    if (L < 0.5) return;
    const neg = horiz ? len1 < len0 : len1 > len0;
    const rr = Math.min(r, thick / 2, L);
    const ops = horiz ? rectOps(r1(a), r1(c0), r1(L), r1(thick), corners(neg, rr)) : rectOps(r1(c0), r1(a), r1(thick), r1(L), corners(neg, rr));
    const op = o.opOf?.(s, i);
    S.path(ops, { fill: color, ...(op != null ? { op } : {}), role: 'bar', s: d.series[s].ci ?? s, i, tip: tip(s, i, v) });
  };
  const label = (txt, x, y, anchor, fill = th.ink) => S.text(x, y, txt, { size: 11, fill, anchor, role: 'value' });
  // valorile deasupra coloanelor: toate sau niciuna; dacă nu încap întregi, în formă scurtă („1.200 lei”, „12,5 mii”)
  let colFmt = fmt;
  if (showLabels && !stacked && !horiz) {
    const room = band / nS - 2;
    const fits = f => { for (let i = 0; i < n; i++) for (let s = 0; s < nS; s++) { const v = val(s, i); if (v != null && textW(f(v), 11) > room) return false; } return true; };
    colFmt = fits(fmt) ? fmt : o.short && fits(o.short) ? o.short : null;
  }
  for (let i = 0; i < n; i++) {
    const c = start + band * i;
    if (stacked) {
      const thick = Math.min(BAR_MAX, band * 0.6), c0 = c + (band - thick) / 2;
      // ultimul segment pe fiecare parte primește capătul rotunjit
      let lastPos = -1, lastNeg = -1;
      for (let s = 0; s < nS; s++) { const v = stackVal(s, i); if (v > 0) lastPos = s; else if (v < 0) lastNeg = s; }
      let p = 0, q = 0, firstP = true, firstN = true;
      for (let s = 0; s < nS; s++) {
        const v = stackVal(s, i);
        if (v == null || v === 0) continue;
        const from = v > 0 ? p : q, to = from + v;
        if (v > 0) p = to; else q = to;
        let a = pos(from), b = pos(to);
        const first = v > 0 ? firstP : firstN;
        if (v > 0) firstP = false; else firstN = false;
        if (!first) a += (b > a ? 1 : -1) * GAP; // spațiul dintre segmente
        if ((b - a) * (pos(to) - pos(from)) <= 0) continue;
        const color = seriesColor(th, d.series[s].ci ?? s, d.series[s].other);
        const raw = d.stack === 'percent' ? val(s, i) : v;
        rect(c0, a, b, thick, color, s === (v > 0 ? lastPos : lastNeg) ? RADIUS : 0, s, i, raw);
        if (showLabels) {
          const txt = fmt(v), tw = textW(txt, 11), L = Math.abs(b - a);
          const fits = horiz ? tw + 8 <= L && thick >= 14 : tw + 4 <= thick && L >= 16;
          if (fits) label(txt, horiz ? (a + b) / 2 : c0 + thick / 2, horiz ? c0 + thick / 2 : (a + b) / 2, 'middle', inkOn(color));
        }
      }
    } else if (o.hist) {
      // histograma: coloanele se ating (o linie subțire în culoarea fundalului le desparte); seriile se suprapun, transparente
      for (let s = 0; s < nS; s++) {
        const v = val(s, i);
        if (v == null || v === 0) continue;
        const color = seriesColor(th, d.series[s].ci ?? s, d.series[s].other);
        const end = pos(v), a = Math.min(base, end), L = Math.abs(end - base);
        if (L < 0.5) continue;
        S.path(rectOps(r1(c), r1(a), r1(band), r1(L)), { fill: color, op: nS > 1 ? 0.55 : null, stroke: nS > 1 ? null : th.bg, sw: 1, role: 'bar', s: d.series[s].ci ?? s, i, tip: tip(s, i, v) });
        if (showLabels && nS === 1 && textW(fmt(v), 11) <= band) label(fmt(v), c + band / 2, end - 8, 'middle');
      }
    } else {
      const avail = band * 0.72;
      const thick = Math.max(1, Math.min(BAR_MAX, (avail - GAP * (nS - 1)) / nS));
      const total = thick * nS + GAP * (nS - 1);
      for (let s = 0; s < nS; s++) {
        const v = val(s, i);
        if (v == null) continue;
        const c0 = c + (band - total) / 2 + s * (thick + GAP);
        const color = seriesColor(th, d.series[s].ci ?? s, d.series[s].other);
        // la Combinat, fiecare serie își are axa (poziția, baza) și formatul
        const P = o.posS ? o.posS(s) : pos, B = o.baseS ? o.baseS(s) : base, lf = o.fmtS ? o.fmtS(s) : colFmt;
        const end = P(v);
        rect(c0, B, end, thick, color, RADIUS, s, i, v);
        if (showLabels && horiz) {
          const right = end >= B;
          if (thick >= 11) label(fmt(v), right ? end + 4 : end - 4, c0 + thick / 2, right ? 'start' : 'end');
        } else if (showLabels && lf) label(lf(v), c0 + thick / 2, end <= B ? end - 8 : end + 9, 'middle');
      }
    }
  }
}

// ---- Plăcintă și inel: legenda cu procentul fiecărei felii, totalul în mijlocul inelului
function round(S, d, th, top, bottom) {
  const vs = (d.series[0]?.values || []).map(v => (hasNum(v) && v > 0 ? v : 0));
  const total = vs.reduce((a, b) => a + b, 0);
  if (!total) { message(S, th, 'Nu sunt valori pozitive de desenat.', top); return; }
  const skipped = (d.series[0]?.values || []).filter(v => hasNum(v) && v < 0).length;
  const W = S.w, H = bottom - top;
  const items = d.cats.map((c, i) => ({ i, label: c.label, v: vs[i], color: seriesColor(th, i, c.other) })).filter(x => x.v > 0);
  const pctTxt = v => fmtNum((v / total) * 100, (v / total) * 100 < 10 ? 1 : 0) + ' %';
  const side = W - 2 * PAD >= H * 1.5;
  const rows = items.map(x => ({ ...x, pt: pctTxt(x.v) }));
  const pctW = Math.max(...rows.map(x => textW(x.pt, 12)));
  let cx, cy, R, lx, ly, lw;
  if (side) {
    lw = Math.min((W - 2 * PAD) * 0.5, 16 + Math.max(...rows.map(x => textW(x.label, 12))) + 10 + pctW);
    R = Math.max(10, Math.min(H / 2 - 4, (W - 2 * PAD - lw - 16) / 2));
    cx = PAD + R; cy = top + H / 2;
    lx = W - PAD - lw; ly = cy - Math.min(rows.length * 20, H) / 2;
  } else {
    lw = W - 2 * PAD;
    const lh = Math.min(rows.length, Math.floor((H * 0.45) / 20)) * 20;
    R = Math.max(10, Math.min((W - 2 * PAD) / 2, (H - lh - 10) / 2));
    cx = W / 2; cy = top + R;
    lx = PAD; ly = top + 2 * R + 10;
  }
  const r0 = d.type === 'donut' ? R * 0.6 : 0;
  let a = -Math.PI / 2;
  for (const x of rows) {
    const da = (x.v / total) * 2 * Math.PI;
    S.path(sliceOps(r1(cx), r1(cy), r1(r0), r1(R), a, a + da), { fill: x.color, stroke: rows.length > 1 ? th.bg : null, sw: GAP, role: 'slice', s: 0, i: x.i, geo: { cx, cy, r0, r1: R, a0: a, a1: a + da }, tip: `${x.label}: ${d.fmt ? d.fmt(x.v) : fmtNum(x.v)} (${x.pt})` });
    a += da;
  }
  if (r0 > 24) {
    // totalul întreg, mai mic, sau în formă scurtă („29,8 mii lei”) – niciodată tăiat
    const u = d.unit || {}, room = r0 * 1.7;
    const full = d.fmt ? d.fmt(total) : fmtNum(total), short = (u.prefix || '') + fmtCompact(total) + (u.suffix || '');
    const [tt, ts] = textW(full, 15, 600) <= room ? [full, 15] : textW(full, 12, 600) <= room ? [full, 12] : [short, textW(short, 15, 600) <= room ? 15 : 12];
    S.text(cx, cy - 7, fitText(tt, room, ts, 600), { size: ts, weight: 600, fill: th.ink, anchor: 'middle', role: 'total' });
    S.text(cx, cy + 11, 'Total', { size: 11, fill: th.ink2, anchor: 'middle' });
  }
  // legenda: câte rânduri încap; restul se văd la atingerea feliilor
  const maxRows = Math.max(1, Math.floor((bottom - ly) / 20));
  rows.slice(0, maxRows).forEach((x, k) => {
    const y = ly + k * 20 + 9;
    S.path(rectOps(lx, y - 5, 10, 10, [2, 2, 2, 2]), { fill: x.color, role: 'legend' });
    S.text(lx + lw, y, x.pt, { size: 12, fill: th.ink2, anchor: 'end' });
    S.text(lx + 16, y, fitText(x.label, lw - 16 - pctW - 10, 12), { size: 12, fill: th.ink });
  });
  if (skipped) d.note = d.note || `${skipped} valori negative nu apar în grafic.`;
}

// ---- Cifra-cheie: valoarea, perioada și variația față de perioada dinainte (săgeată + text, nu doar culoare)
function kpi(S, d, th, top, bottom) {
  const k = d.kpi || {};
  const W = S.w;
  const fmt = d.fmt || (v => fmtNum(v, null, 2));
  if (!hasNum(k.value)) { message(S, th, 'Nu sunt valori de desenat.', top); return; }
  let vt = fmt(k.value), size = 44;
  while (size > 18 && textW(vt, size, 600) > W - 2 * PAD) size -= 2;
  if (textW(vt, size, 600) > W - 2 * PAD) vt = (d.unit?.prefix || '') + fmtCompact(k.value) + (d.unit?.suffix || '');
  const hasDelta = hasNum(k.prev);
  const block = 18 + size + (hasDelta ? 22 : 0);
  let y = top + Math.max(0, (bottom - top - block) / 2);
  S.text(PAD, y + 8, fitText([k.name, k.label].filter(Boolean).join(' · '), W - 2 * PAD, 13), { size: 13, fill: th.ink2, role: 'kpi-label' });
  y += 18;
  S.text(PAD, y + size / 2, vt, { size, weight: 600, fill: th.ink, role: 'kpi-value' });
  y += size + 4;
  if (hasDelta) {
    const diff = k.value - k.prev;
    const up = diff > 0, flat = diff === 0;
    const good = flat ? null : up === (d.upGood !== false);
    const arrow = flat ? '■' : up ? '▲' : '▼';
    const rel = k.prev ? `${diff > 0 ? '+' : ''}${fmtNum((diff / Math.abs(k.prev)) * 100, 1)} %` : `${diff > 0 ? '+' : ''}${fmt(diff)}`;
    const txt = fitText(`${arrow} ${rel} față de ${k.prevLabel || 'perioada anterioară'} (${fmt(k.prev)})`, W - 2 * PAD, 13);
    S.text(PAD, y + 9, txt, { size: 13, weight: 600, fill: good == null ? th.ink2 : good ? th.up : th.down, role: 'kpi-delta' });
  }
}

// ---- Indicator: semicerc de la 0 la capătul scalei (ținta + 25 %, sau valoarea dacă trece de ea);
// benzile: până la bands[0] % din țintă roșu, până la bands[1] galben, apoi verde (invers dacă scăderea e bună);
// acul arată valoarea; un semn și eticheta pentru țintă; sub ac: valoarea, % din țintă și variația față de perioada dinainte.
export const gaugeAngle = (v, max) => Math.PI + Math.PI * Math.max(0, Math.min(1, (v || 0) / max));
function gauge(S, d, th, top, bottom) {
  const k = d.kpi || {}, W = S.w;
  const fmt = d.fmt || (v => fmtNum(v, null, 2));
  if (!hasNum(k.value)) { message(S, th, 'Nu sunt valori de desenat.', top); return; }
  const tg = hasNum(k.target) && k.target > 0 ? k.target : null;
  const label = [k.name, k.label].filter(Boolean).join(' · ');
  S.text(PAD, top + 8, fitText(label, W - 2 * PAD, 13), { size: 13, fill: th.ink2, role: 'kpi-label' });
  top += 22;
  const hasDelta = hasNum(k.prev);
  const below = 30 + (tg ? 18 : 0) + (hasDelta ? 18 : 0);
  const R = Math.max(30, Math.min((W - 2 * PAD) / 2 - 8, bottom - top - below - 4));
  const cx = W / 2, cy = top + R + 4, r0 = R * 0.68;
  const max = tg ? Math.max(tg * 1.25, k.value) : Math.max(k.value, 1);
  const good = d.upGood !== false;
  const [b1, b2] = k.bands || [70, 90];
  // benzile (sau, fără țintă, un singur arc gri)
  const bands = tg ? [[0, tg * b1 / 100, good ? th.down : th.up], [tg * b1 / 100, tg * b2 / 100, th.mid], [tg * b2 / 100, max, good ? th.up : th.down]] : [[0, max, th.grid]];
  for (const [a, b, color] of bands) {
    if (b <= a) continue;
    S.path(sliceOps(r1(cx), r1(cy), r0, R, gaugeAngle(a, max), gaugeAngle(Math.min(b, max), max)), { fill: color, op: 0.85, stroke: th.bg, sw: 1.5, role: 'band', range: [a, b] });
  }
  // ținta: o liniuță peste arc și valoarea ei
  if (tg) {
    const a = gaugeAngle(tg, max);
    S.line(r1(cx + (r0 - 6) * Math.cos(a)), r1(cy + (r0 - 6) * Math.sin(a)), r1(cx + (R + 6) * Math.cos(a)), r1(cy + (R + 6) * Math.sin(a)), th.ink, 3, 'target');
  }
  S.text(r1(cx - (R + r0) / 2), r1(cy + 12), fmtCompactU(d, 0), { size: 11, fill: th.ink2, anchor: 'middle', role: 'gauge-min' });
  S.text(r1(cx + (R + r0) / 2), r1(cy + 12), fmtCompactU(d, max), { size: 11, fill: th.ink2, anchor: 'middle', role: 'gauge-max' });
  // acul
  const a = gaugeAngle(k.value, max), len = R - 4;
  S.add({ k: 'line', x1: r1(cx), y1: r1(cy), x2: r1(cx + len * Math.cos(a)), y2: r1(cy + len * Math.sin(a)), stroke: th.ink, sw: 3, role: 'needle', angle: a });
  S.circle(r1(cx), r1(cy), 6, { fill: th.ink, role: 'hub' });
  let y = cy + 22;
  let vt = fmt(k.value), size = 22;
  if (textW(vt, size, 600) > W - 2 * PAD) vt = (d.unit?.prefix || '') + fmtCompact(k.value) + (d.unit?.suffix || '');
  S.text(cx, y + 6, vt, { size, weight: 600, fill: th.ink, anchor: 'middle', role: 'kpi-value' });
  y += 26;
  if (tg) {
    const pct = (k.value / tg) * 100;
    S.text(cx, y, fitText(`${fmtNum(pct, pct < 10 ? 1 : 0)} % din țintă (${k.targetName ? k.targetName + ': ' : ''}${fmt(tg)})`, W - 2 * PAD, 12), { size: 12, fill: th.ink2, anchor: 'middle', role: 'gauge-pct' });
    y += 18;
  }
  if (hasDelta) {
    const diff = k.value - k.prev, up = diff > 0, flat = diff === 0;
    const ok = flat ? null : up === good;
    const rel = k.prev ? `${diff > 0 ? '+' : ''}${fmtNum((diff / Math.abs(k.prev)) * 100, 1)} %` : `${diff > 0 ? '+' : ''}${fmt(diff)}`;
    S.text(cx, y, fitText(`${flat ? '■' : up ? '▲' : '▼'} ${rel} față de ${k.prevLabel || 'perioada anterioară'}`, W - 2 * PAD, 12), { size: 12, weight: 600, fill: ok == null ? th.ink2 : ok ? th.up : th.down, anchor: 'middle', role: 'kpi-delta' });
  }
}
const fmtCompactU = (d, v) => (d.unit?.prefix || '') + (Math.abs(v) >= 1e4 ? fmtCompact(v) : fmtNum(v, null, Math.abs(v) < 10 ? 1 : 0)) + (d.unit?.suffix || '');

// ---- Harta calendar: coloane de săptămâni (luni sus, duminică jos), lunile deasupra, 5 nuanțe după valoare
export const CAL_CELL = 14, CAL_GAP = 3;
const ZILE_S = ['L', '', 'Mi', '', 'V', '', 'D'];
const LUNI_C = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sep.', 'oct.', 'nov.', 'dec.'];
export const calStep = (v, max) => (v == null || !(max > 0) || v <= 0 ? -1 : Math.min(4, Math.floor((v / max) * 5 - 1e-9)));
function calendar(S, d, th, top) {
  const vs = d.series[0].values, n = d.cats.length;
  const pal = CAL_STEPS[th.name] || CAL_STEPS.dark;
  const max = Math.max(0, ...vs.filter(hasNum));
  const first = new Date(d.cats[0].key + 'T00:00:00Z');
  const wd0 = (first.getUTCDay() + 6) % 7; // 0 = luni
  const step = CAL_CELL + CAL_GAP, left = PAD + 22, gridTop = top + 16;
  for (let r = 0; r < 7; r++) if (ZILE_S[r]) S.text(PAD, gridTop + r * step + CAL_CELL / 2, ZILE_S[r], { size: 10, fill: th.ink2, role: 'weekday' });
  let lastMonth = -1;
  for (let i = 0; i < n; i++) {
    const pos = wd0 + i, col = Math.floor(pos / 7), row = pos % 7;
    const x = left + col * step, y = gridTop + row * step;
    const key = d.cats[i].key, m = +key.slice(5, 7) - 1;
    if (m !== lastMonth) { // numele lunii deasupra primei săptămâni în care apare
      S.text(x, top + 6, LUNI_C[m] + (m === 0 || lastMonth === -1 ? ' ' + key.slice(0, 4) : ''), { size: 10, fill: th.ink2, role: 'month' });
      lastMonth = m;
    }
    const v = vs[i], k = calStep(v, max);
    S.path(rectOps(x, y, CAL_CELL, CAL_CELL, [2, 2, 2, 2]), { fill: k < 0 ? th.grid : pal[k], role: 'day', s: 0, i, ...(k >= 0 ? { lvl: k } : {}),
      tip: `${d.cats[i].label}: ${v == null ? 'fără valoare' : d.fmt ? d.fmt(v) : fmtNum(v, null, 2)}` });
  }
  // legenda: Mai puțin ■■■■■ Mai mult
  const ly = gridTop + 7 * step + 8;
  let lx = left;
  S.text(lx, ly + 6, 'Mai puțin', { size: 10, fill: th.ink2, role: 'cal-legend' });
  lx += textW('Mai puțin', 10) + 6;
  for (const c of pal) { S.path(rectOps(lx, ly, 12, 12, [2, 2, 2, 2]), { fill: c, role: 'cal-legend' }); lx += 15; }
  S.text(lx + 3, ly + 6, 'Mai mult', { size: 10, fill: th.ink2, role: 'cal-legend' });
}
export const calendarWidth = n => PAD + 22 + Math.ceil((n + 6) / 7) * (CAL_CELL + CAL_GAP) + PAD;

// data: ce întoarce chartData (sau echivalent); o: { w, h, theme: 'dark' | 'light', header }
export function buildScene(d, { w = 360, h = 240, theme = 'dark', header: showHeader = true } = {}) {
  const th = THEMES[theme] || THEMES.dark;
  const S = new Scene(w, h, th);
  d = { ...d };
  S.label = [d.title, d.subtitle].filter(Boolean).join(' – ') || 'Grafic';
  // seriile ascunse (atingerea legendei): rămân în legendă, estompate; culorile celorlalte nu se schimbă
  const hidden = new Set(d.hidden || []);
  const cart = !['kpi', 'pie', 'donut', 'gauge', 'calendar'].includes(d.type);
  if (cart && d.series?.length) {
    d.legendAll = d.series.map((s, i) => ({ label: s.label, ci: i, other: s.other, as: s.as, off: hidden.has(i) }));
    if (d.trends) d.trends = d.trends.filter(tr => !hidden.has(tr.s));
    d.series = d.series.map((s, i) => ({ ...s, ci: i })).filter(s => !hidden.has(s.ci));
  }
  let top = showHeader ? header(S, d, th, w) : PAD;
  const bottom = h - PAD - (d.note ? 18 : 0);
  const noData = d.type === 'kpi' || d.type === 'gauge' ? !d.kpi : d.type === 'scatter' ? !d.points?.length : !d.cats?.length || !(cart ? d.legendAll : d.series)?.length;
  if (noData) message(S, th, d.note && (!d.cats?.length || d.type === 'scatter') ? d.note : 'Nu sunt date pentru grafic.', top);
  else if (d.type === 'kpi') kpi(S, d, th, top, bottom);
  else if (d.type === 'gauge') gauge(S, d, th, top, bottom);
  else if (d.type === 'calendar') calendar(S, d, th, top, bottom);
  else if (d.type === 'scatter') scatter(S, d, th, top, bottom, hidden);
  else if (d.type === 'pie' || d.type === 'donut') round(S, d, th, top, bottom);
  else cartesian(S, d, th, top, bottom);
  // nota graficului („Altele: …”, selecția lipsă) stă pe grafic, nu doar pe ecran
  if (d.note && !(noData && (!d.cats?.length || d.type === 'scatter'))) S.text(PAD, h - PAD - 6, fitText(d.note, w - 2 * PAD, 11), { size: 11, fill: th.ink2, role: 'note' });
  return S;
}

// ---- Ieșirea SVG
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function svgPath(ops) {
  let s = '';
  for (const op of ops) {
    if (op[0] === 'M' || op[0] === 'L') s += `${op[0]}${r1(op[1])} ${r1(op[2])}`;
    else if (op[0] === 'Z') s += 'Z';
    else {
      const [, cx, cy, r, a0, a1, ccw] = op;
      const pt = a => `${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
      const span = Math.abs(a1 - a0);
      if (span >= 2 * Math.PI - 1e-6) { // cerc întreg: două jumătăți
        const mid = a0 + (a1 - a0) / 2;
        s += `L${pt(a0)}A${r1(r)} ${r1(r)} 0 0 ${ccw ? 0 : 1} ${pt(mid)}A${r1(r)} ${r1(r)} 0 0 ${ccw ? 0 : 1} ${pt(a1)}`;
      } else s += `L${pt(a0)}A${r1(r)} ${r1(r)} 0 ${span > Math.PI ? 1 : 0} ${ccw ? 0 : 1} ${pt(a1)}`;
    }
  }
  return s;
}
const dataAttrs = it => (it.role ? ` data-role="${it.role}"` : '') + (it.s != null ? ` data-s="${it.s}"` : '') + (it.i != null ? ` data-i="${it.i}"` : '');
export function toSVG(sc) {
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sc.w} ${sc.h}" width="${sc.w}" height="${sc.h}" font-family='${FONT}' role="img" aria-label="${esc(sc.label)}">`,
    `<rect width="${sc.w}" height="${sc.h}" fill="${sc.bg}"/>`];
  const anchor = { start: 'start', middle: 'middle', end: 'end' };
  for (const it of sc.items) {
    const t = it.tip ? `<title>${esc(it.tip)}</title>` : '';
    if (it.k === 'path') {
      const paint = `fill="${it.fill || 'none'}"${it.op != null ? ` fill-opacity="${it.op}"` : ''}${it.stroke ? ` stroke="${it.stroke}" stroke-width="${it.sw || 1}" stroke-linejoin="round" stroke-linecap="round"` : ''}${it.dash ? ` stroke-dasharray="${it.dash}"` : ''}`;
      o.push(`<path d="${svgPath(it.ops)}" ${paint}${dataAttrs(it)}>${t}</path>`);
    } else if (it.k === 'circle') {
      o.push(`<circle cx="${it.cx}" cy="${it.cy}" r="${it.r}" fill="${it.fill}"${it.op != null ? ` fill-opacity="${it.op}"` : ''}${it.stroke ? ` stroke="${it.stroke}" stroke-width="${it.sw}"` : ''}${dataAttrs(it)}>${t}</circle>`);
    } else if (it.k === 'line') {
      o.push(`<line x1="${r1(it.x1)}" y1="${r1(it.y1)}" x2="${r1(it.x2)}" y2="${r1(it.y2)}" stroke="${it.stroke}" stroke-width="${it.sw}" stroke-linecap="round"${it.dash ? ` stroke-dasharray="${it.dash}"` : ''}${it.op != null ? ` stroke-opacity="${it.op}"` : ''}${dataAttrs(it)}/>`);
    } else if (it.k === 'text') {
      const rot = it.rot ? ` transform="rotate(${it.rot} ${r1(it.x)} ${r1(it.y)})"` : '';
      o.push(`<text x="${r1(it.x)}" y="${r1(it.y)}" font-size="${it.size}"${it.weight !== 400 ? ` font-weight="${it.weight}"` : ''} fill="${it.fill}" text-anchor="${anchor[it.anchor]}" dominant-baseline="central"${rot}${dataAttrs(it)}>${esc(it.t)}</text>`);
    }
  }
  o.push('</svg>');
  return o.join('');
}

// ---- Ieșirea canvas (k = pixeli pe unitate: 2–3 pe ecran, ~2,8 pentru 200 dpi pe hârtie)
function canvasPath(c, ops) {
  c.beginPath();
  for (const op of ops) {
    if (op[0] === 'M') c.moveTo(op[1], op[2]);
    else if (op[0] === 'L') c.lineTo(op[1], op[2]);
    else if (op[0] === 'Z') c.closePath();
    else c.arc(op[1], op[2], op[3], op[4], op[5], !!op[6]);
  }
}
export function drawCanvas(sc, canvas, k = 2) {
  canvas.width = Math.round(sc.w * k);
  canvas.height = Math.round(sc.h * k);
  const c = canvas.getContext('2d');
  c.setTransform(k, 0, 0, k, 0, 0);
  c.fillStyle = sc.bg;
  c.fillRect(0, 0, sc.w, sc.h);
  const align = { start: 'left', middle: 'center', end: 'right' };
  for (const it of sc.items) {
    c.globalAlpha = 1;
    if (it.k === 'path') {
      canvasPath(c, it.ops);
      if (it.fill) { c.globalAlpha = it.op ?? 1; c.fillStyle = it.fill; c.fill(); c.globalAlpha = 1; }
      if (it.stroke) { c.strokeStyle = it.stroke; c.lineWidth = it.sw || 1; c.lineJoin = 'round'; c.lineCap = 'round'; c.setLineDash(it.dash ? it.dash.split(' ').map(Number) : []); c.stroke(); c.setLineDash([]); }
    } else if (it.k === 'circle') {
      c.beginPath(); c.arc(it.cx, it.cy, it.r, 0, 2 * Math.PI);
      c.globalAlpha = it.op ?? 1; c.fillStyle = it.fill; c.fill(); c.globalAlpha = 1;
      if (it.stroke) { c.strokeStyle = it.stroke; c.lineWidth = it.sw; c.stroke(); }
    } else if (it.k === 'line') {
      c.beginPath(); c.moveTo(it.x1, it.y1); c.lineTo(it.x2, it.y2);
      c.globalAlpha = it.op ?? 1; c.strokeStyle = it.stroke; c.lineWidth = it.sw; c.lineCap = 'round'; c.setLineDash(it.dash ? it.dash.split(' ').map(Number) : []); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    } else if (it.k === 'text') {
      c.font = `${it.weight} ${it.size}px ${FONT}`;
      c.fillStyle = it.fill; c.textAlign = align[it.anchor]; c.textBaseline = 'middle';
      if (it.rot) { c.save(); c.translate(it.x, it.y); c.rotate((it.rot * Math.PI) / 180); c.fillText(it.t, 0, 0); c.restore(); }
      else c.fillText(it.t, it.x, it.y);
    }
  }
  return canvas;
}
// PNG (Blob) din scenă, la k pixeli pe unitate
export function toPNG(sc, k = 3) {
  const cv = document.createElement('canvas');
  drawCanvas(sc, cv, k);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}

// ---- Atingerea pe grafic (coordonate în unitățile scenei). Zona de atingere e mai mare decât semnul.
// -> { kind: 'legend', s } | { kind: 'mark', item } (item are s, i, tip) | null
export function hitTest(sc, x, y, tol = 16) {
  for (const hb of sc.hits) if (x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h) return { kind: 'legend', s: hb.s };
  let best = null, bestD = Infinity;
  for (const it of sc.items) {
    if (!it.tip) continue;
    let dist;
    if (it.k === 'circle') dist = Math.max(0, Math.hypot(x - it.cx, y - it.cy) - it.r);
    else if (it.geo) {
      const g = it.geo, r = Math.hypot(x - g.cx, y - g.cy);
      let a = Math.atan2(y - g.cy, x - g.cx);
      while (a < g.a0) a += 2 * Math.PI;
      dist = r >= g.r0 && r <= g.r1 + 4 && a <= g.a1 ? 0 : Infinity;
    } else {
      const ps = it.ops.filter(o => o[0] === 'M' || o[0] === 'L');
      const xs = ps.map(o => o[1]), ys = ps.map(o => o[2]);
      const dx = Math.max(Math.min(...xs) - x, 0, x - Math.max(...xs)), dy = Math.max(Math.min(...ys) - y, 0, y - Math.max(...ys));
      dist = Math.hypot(dx, dy);
    }
    if (dist < bestD) { bestD = dist; best = it; }
  }
  return best && bestD <= tol ? { kind: 'mark', item: best } : null;
}
