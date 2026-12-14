// Grafice (etapa 3, R1.1–R1.2): modelul salvat în tabel (t.charts) și datele gata de desenat.
// Datele vin din motorul de grupare (aggregate.js) și nu depind de locul unde se afișează graficul
// (ecran, raport, formular). Desenul îl face chartdraw.js.
//
// Grafic: {
//   id, name, type: 'column' | 'bar' | 'line' | 'area' | 'combo' | 'pie' | 'donut' | 'kpi' | 'scatter' | 'histogram' | 'pareto' | 'waterfall' | 'gauge' | 'calendar',
//   source: { kind: 'table' | 'selection' | 'view', sid },   – tot tabelul, o selecție salvată (R0.1), lista afișată
//   cat:    { fid, by, n } | null,                           – categoria (grupare ca în aggregate.js)
//   split:  { fid, by, n } | null,                           – câte o serie pentru fiecare valoare a acestui câmp
//   values: [{ fn, fid, name?, as?, axis? }],                – seriile (cu split: doar prima); la Combinat:
//           as: 'column' | 'line' (forma seriei), axis: 'y' | 'y2' (axa din stânga / a doua axă, din dreapta)
//   stack:  'none' | 'stacked' | 'percent',
//   sort:   { by: 'cat' | 'value', dir: 1 | -1 }, top: N (0 = toate; restul intră în „Altele”),
//   style:  { title, subtitle, labels: 'auto' | 'on' | 'off', legend: 'auto' | 'off', dec, prefix, suffix,
//             axis: { zero, min, max, log }, upGood, empty,
//             trend: 'none' | 'linear' | 'ma3' | 'ma6' | 'ma12' },  – linia de tendință (R11 G1)
//   values[0].minus: { fid, value } – Cascadă: înregistrările cu această valoare a câmpului scad din total (R11 G3)
//   target: { kind: 'fixed' | 'field', value, fid, fn } – Indicator: ținta (un număr sau un câmp, adunat pe perioadă)
//   style.bands: [a, b] – Indicator: benzile roșu / galben / verde, în % din țintă (implicit 70, 90)
//   style.months: 3 | 6 | 12 – Harta calendar: câte luni arată (până la ultima zi cu date)
//   size:   fid | ''                                         – Dispersie: mărimea punctului (bule) după un câmp numeric
//   created }
// Dispersie (R11 G2): fiecare înregistrare e un punct; cat.fid = axa X (număr sau dată), values[0].fid = axa Y,
//   split = culoarea după un câmp. Histogramă: cat.fid = câmpul numeric, cat.n = lățimea intervalului (0 = aleasă singură),
//   valoarea = numărul înregistrărilor din interval, split = câte o histogramă (suprapuse) pe valoare.
import { uid, fmtNum } from './format.js';
import { ftype, getVal, show } from './fields.js';
import { aggregate, topN, FN_LABELS, BY_LABELS } from './aggregate.js';
import { selectionRows } from './selections.js';
import { fieldFinder, isExtId } from './chartfields.js';

export const CHART_TYPES = ['column', 'bar', 'line', 'area', 'combo', 'scatter', 'histogram', 'pareto', 'waterfall', 'pie', 'donut', 'kpi', 'gauge', 'calendar'];
export const TYPE_LABELS = { column: 'Coloane', bar: 'Bare', line: 'Linie', area: 'Arie', combo: 'Combinat', scatter: 'Dispersie', histogram: 'Histogramă', pareto: 'Pareto', waterfall: 'Cascadă', pie: 'Plăcintă', donut: 'Inel', kpi: 'Cifră-cheie', gauge: 'Indicator', calendar: 'Hartă calendar' };
export const TARGET_FNS = ['sum', 'avg', 'max', 'min'];
export const CAL_MONTHS = [3, 6, 12];
export const PARETO_CUT = 80; // pragul liniei Pareto (%)
export const WATERFALL_FNS = ['sum', 'count']; // la cascadă, valorile se adună pas cu pas
export const TRENDS = ['none', 'linear', 'ma3', 'ma6', 'ma12'];
export const TREND_LABELS = { none: 'Fără', linear: 'Liniară', ma3: 'Medie mobilă (3)', ma6: 'Medie mobilă (6)', ma12: 'Medie mobilă (12)' };
// tipurile care pot avea linie de tendință (categoriile pe axa orizontală, în ordinea lor)
export const TREND_TYPES = ['column', 'line', 'area', 'combo', 'scatter'];
// câmpurile pe care le acceptă axele: numere (și, pe axa X a dispersiei, date)
export const isNumField = f => !!f && ['int', 'decimal', 'currency', 'autonumber', 'formula'].includes(ftype(f)) && f.type !== 'password';
export const isDateField = f => !!f && ['date', 'datetime'].includes(ftype(f));
export const SCATTER_DENSE = 3000; // peste atâtea puncte, punctele se desenează mai mici și transparente
export const STACK_LABELS = { none: 'alăturate', stacked: 'stivuite', percent: 'stivuite 100%' };
export const CHART_FNS = ['count', 'sum', 'avg', 'min', 'max', 'pct'];
export const MAX_SERIES = 8; // câte culori are paleta; seriile în plus intră în „Altele”
export const OTHER_LABEL = 'Altele';

const str = v => (typeof v === 'string' ? v : '');
const numOr = (v, d = null) => (v === '' || v == null || !isFinite(+v) ? d : +v);
const grp = g => (g && g.fid ? { fid: String(g.fid), by: g.by || 'value', n: numOr(g.n, 0) } : null);

// benzile indicatorului: două praguri crescătoare între 1 și 200 (% din țintă)
function normBands(b) {
  const v = (Array.isArray(b) ? b : []).map(Number).filter(x => isFinite(x) && x > 0 && x <= 200).slice(0, 2);
  return v.length === 2 && v[0] < v[1] ? v : [70, 90];
}
function normTarget(tg) {
  const kind = tg?.kind === 'field' ? 'field' : 'fixed';
  return { kind, value: numOr(tg?.value), fid: str(tg?.fid), fn: TARGET_FNS.includes(tg?.fn) ? tg.fn : 'sum' };
}

export function normChart(c) {
  const type = CHART_TYPES.includes(c?.type) ? c.type : 'column';
  const src = c?.source || {};
  const values = (Array.isArray(c?.values) ? c.values : [])
    .filter(v => CHART_FNS.includes(v?.fn))
    .map(v => ({ fn: v.fn, fid: v.fid ? String(v.fid) : '', ...(str(v.name) ? { name: v.name } : {}),
      ...(['column', 'line'].includes(v.as) ? { as: v.as } : {}), ...(v.axis === 'y2' ? { axis: 'y2' } : {}),
      ...(v.minus?.fid ? { minus: { fid: String(v.minus.fid), value: String(v.minus.value ?? '') } } : {}) }))
    .slice(0, MAX_SERIES);
  const st = c?.style || {}, ax = st.axis || {};
  const dec = numOr(st.dec);
  return {
    id: c?.id || uid(), name: String(c?.name || 'Grafic'), type,
    source: { kind: ['table', 'selection', 'view'].includes(src.kind) ? src.kind : 'table', sid: str(src.sid) },
    cat: grp(c?.cat), split: grp(c?.split),
    values: values.length ? values : [{ fn: 'count', fid: '' }],
    stack: ['none', 'stacked', 'percent'].includes(c?.stack) ? c.stack : 'none',
    sort: { by: c?.sort?.by === 'value' ? 'value' : 'cat', dir: c?.sort?.dir === -1 ? -1 : 1 },
    top: Math.max(0, Math.floor(numOr(c?.top, 0))),
    style: {
      title: str(st.title), subtitle: str(st.subtitle),
      labels: ['on', 'off'].includes(st.labels) ? st.labels : 'auto',
      legend: st.legend === 'off' ? 'off' : 'auto',
      dec: dec == null ? null : Math.min(6, Math.max(0, Math.round(dec))),
      prefix: str(st.prefix), suffix: str(st.suffix),
      axis: { zero: ax.zero !== false, min: numOr(ax.min), max: numOr(ax.max), log: !!ax.log },
      upGood: st.upGood !== false,
      empty: st.empty !== false,
      trend: TRENDS.includes(st.trend) ? st.trend : 'none',
      bands: normBands(st.bands),
      months: CAL_MONTHS.includes(+st.months) ? +st.months : 12,
    },
    target: normTarget(c?.target),
    size: str(c?.size),
    created: c?.created || Date.now(),
  };
}

// Salvează (adaugă sau înlocuiește după id) / șterge un grafic în tabel; tabelul se scrie de către apelant.
export function putChart(t, c) {
  c = normChart(c);
  const i = (t.charts || []).findIndex(x => x.id === c.id);
  t.charts = [...(t.charts || [])];
  if (i >= 0) t.charts[i] = c; else t.charts.push(c);
  return c;
}
export function dropChart(t, id) {
  t.charts = (t.charts || []).filter(x => x.id !== id);
}

// Înregistrările graficului. opts: { viewRows (lista afișată), findField }.
// Întoarce null dacă selecția graficului nu mai există.
export function chartRows(t, recs, c, opts = {}) {
  c = normChart(c);
  if (c.source.kind === 'view') return opts.viewRows || recs;
  if (c.source.kind === 'selection') {
    const s = (t.selections || []).find(x => x.id === c.source.sid);
    return s ? selectionRows(t, recs, s, opts) : null;
  }
  return recs;
}

// ---- Formatul valorilor: după prima serie a axei (la Combinat, a doua axă are formatul ei)
function unitOf(c, findField, v0 = c.values[0]) {
  const f = v0.fid ? findField(v0.fid) : null;
  let dec = 0, suffix = '';
  if (v0.fn === 'pct') { dec = 1; suffix = ' %'; }
  else if (v0.fn !== 'count' && f) {
    const ty = f.type === 'formula' ? 'decimal' : ftype(f);
    if (f.type === 'currency') { dec = f.decimals === '' || f.decimals == null ? 2 : +f.decimals; suffix = ' ' + (f.currency || 'lei'); }
    else if (ty === 'decimal') dec = f.decimals === '' || f.decimals == null ? 2 : +f.decimals;
    if (f.type !== 'currency' && f.suffix) suffix = ' ' + f.suffix;
    if (v0.fn === 'avg' && dec < 2 && f.type !== 'currency') dec = 2;
  }
  if (c.style.dec != null) dec = c.style.dec;
  const prefix = c.style.prefix || '';
  if (c.style.suffix) suffix = ' ' + c.style.suffix.trim();
  return { dec, prefix, suffix, pct: v0.fn === 'pct' };
}
export const fmtUnit = (u, v) => (v == null ? '' : u.prefix + fmtNum(v, u.dec) + u.suffix);

// Numele unei serii (măsuri) și descrierea categoriei.
export function measureLabel(m, findField) {
  if (m.name) return m.name;
  if (m.fn === 'count' && !m.fid) return 'Număr de înregistrări';
  const f = m.fid ? findField(m.fid) : null;
  if (m.fn === 'pct') return f ? `% din ${f.name}` : '% din înregistrări';
  return f ? `${FN_LABELS[m.fn]} ${f.name}` : FN_LABELS[m.fn];
}
const groupLabel = (g, findField) => {
  const f = findField(g.fid);
  if (!f) return '';
  return g.by === 'value' ? f.name : g.by === 'prefix' || g.by === 'interval' ? `${f.name} (${BY_LABELS[g.by]})` : `${BY_LABELS[g.by]} (${f.name})`;
};

const ids = rs => (rs || []).map(r => r.id); // înregistrările din spatele unei bare / felii (detaliere)
const plain = v => (typeof v === 'number' && isFinite(v) ? v : null); // minim / maxim pe date nu se desenează

// Linia de tendință pe valorile unei serii (indicele categoriei = x). Categoriile `skip` (ex. „Altele”) nu intră.
//   linear: dreapta celor mai mici pătrate, pe intervalul dintre primul și ultimul punct cu valoare;
//   maN:    media ultimelor N categorii (toate cu valoare), de la a N-a încolo.
// -> valorile tendinței (null unde nu există) sau null dacă nu sunt destule puncte
export function trendValues(values, kind, skip = () => false) {
  const n = values.length;
  const ok = i => !skip(i) && typeof values[i] === 'number' && isFinite(values[i]);
  const out = new Array(n).fill(null);
  if (kind === 'linear') {
    const pts = [];
    for (let i = 0; i < n; i++) if (ok(i)) pts.push([i, values[i]]);
    if (pts.length < 2) return null;
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let sxy = 0, sxx = 0;
    for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
    const b = sxx ? sxy / sxx : 0, a = my - b * mx;
    for (let i = pts[0][0]; i <= pts[pts.length - 1][0]; i++) if (!skip(i)) out[i] = a + b * i;
    return out;
  }
  const m = /^ma(\d+)$/.exec(kind);
  if (!m) return null;
  const w = +m[1];
  let any = false;
  for (let i = w - 1; i < n; i++) {
    let sum = 0, all = true;
    for (let k = i - w + 1; k <= i; k++) { if (!ok(k)) { all = false; break; } sum += values[k]; }
    if (all) { out[i] = sum / w; any = true; }
  }
  return any ? out : null;
}

// ---- Histograma: lățimea intervalelor
// Regula Freedman–Diaconis (2 × distanța intercuartilă / ∛n), rotunjită în sus la 1, 2, 5 × 10ⁿ;
// cel puțin 1 la numere întregi și cel mult MAX_BINS intervale.
export const MAX_BINS = 60;
export function niceUp(x) {
  if (!(x > 0) || !isFinite(x)) return 1;
  const mag = 10 ** Math.floor(Math.log10(x)), r = x / mag;
  return +((r <= 1 + 1e-9 ? 1 : r <= 2 + 1e-9 ? 2 : r <= 5 + 1e-9 ? 5 : 10) * mag).toPrecision(12);
}
const quantile = (a, q) => { const p = (a.length - 1) * q, i = Math.floor(p); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (p - i); };
export function binWidth(values, { int = false } = {}) {
  const a = values.filter(v => typeof v === 'number' && isFinite(v)).sort((x, y) => x - y);
  if (!a.length) return 1;
  const span = a[a.length - 1] - a[0];
  let w = 2 * (quantile(a, 0.75) - quantile(a, 0.25)) / Math.cbrt(a.length);
  if (!(w > 0)) w = span / Math.max(1, Math.ceil(Math.sqrt(a.length)));
  if (!(w > 0)) w = 1;
  w = niceUp(w);
  if (span / w > MAX_BINS) w = niceUp(span / MAX_BINS);
  if (int && w < 1) w = 1;
  return w;
}

// Culoarea după un câmp (dispersie): seriile = valorile câmpului (cele mai multe 7 + „Altele”); of: id → indicele seriei
function colorSeries(t, rows, split, findField, dropEmpty) {
  const all = aggregate(t, rows, { groups: [{ ...split, dir: 1, sortBy: 'key' }], measures: [{ fn: 'count' }], findField }).children.filter(x => !dropEmpty || !x.empty);
  let keep = all;
  if (all.length > MAX_SERIES) {
    const big = new Set([...all].sort((a, b) => b.rows.length - a.rows.length).slice(0, MAX_SERIES - 1).map(x => x.key));
    keep = all.filter(x => big.has(x.key));
  }
  const series = keep.map(x => ({ key: x.key, label: x.label, values: [] }));
  const of = new Map();
  keep.forEach((x, s) => { for (const r of x.rows) if (!of.has(r.id)) of.set(r.id, s); });
  if (keep.length < all.length) {
    const o = series.push({ key: '\u0000altele', label: OTHER_LABEL, other: true, values: [] }) - 1;
    for (const x of all) if (!keep.includes(x)) for (const r of x.rows) if (!of.has(r.id)) of.set(r.id, o);
  }
  return { series, of, rest: all.length - keep.length };
}

// Dreapta celor mai mici pătrate prin puncte [x, y], cu R² (cât din variația lui y o explică dreapta)
export function linearFit(pts) {
  const n = pts.length;
  if (n < 2) return null;
  let mx = 0, my = 0;
  for (const [x, y] of pts) { mx += x; my += y; }
  mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  if (!sxx) return null;
  const b = sxy / sxx, a = my - b * mx;
  return { a, b, r2: syy ? (sxy * sxy) / (sxx * syy) : 1 };
}

const DAYMS = 864e5;
// valoarea unei înregistrări pe o axă: numărul sau, la date, ziua (numărul de zile de la 1970)
function axisVal(f, v) {
  if (v == null || Array.isArray(v)) return null;
  if (isDateField(f)) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(v));
    return m ? (Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / DAYMS) : null;
  }
  return typeof v === 'number' && isFinite(v) ? v : null;
}
export const dayToISO = d => new Date(Math.round(d * DAYMS)).toISOString().slice(0, 10);

function scatterData(t, rows, c, base, findField) {
  const xf = c.cat ? findField(c.cat.fid) : null, yf = c.values[0].fid ? findField(c.values[0].fid) : null;
  const sf = c.size ? findField(c.size) : null, cf = c.split ? findField(c.split.fid) : null;
  const out = { ...base, cats: [], series: [], points: [] };
  if (!xf || !yf || !(isNumField(xf) || isDateField(xf)) || !isNumField(yf)) {
    out.note = 'Alege câmpurile axelor: X (număr sau dată) și Y (număr).';
    return out;
  }
  const yu = unitOf(c, findField, { fn: 'sum', fid: yf.id });
  const xu = isDateField(xf) ? null : unitOf({ ...c, style: { ...c.style, dec: null, prefix: '', suffix: '' } }, findField, { fn: 'sum', fid: xf.id });
  out.unit = yu; out.fmt = v => fmtUnit(yu, v);
  out.xDate = !xu; out.xUnit = xu;
  out.fmtX = xu ? v => fmtUnit(xu, v) : v => show({ type: 'date' }, dayToISO(v));
  out.xName = xf.name; out.yName = yf.name;
  out.subtitle = c.style.subtitle || [`${yf.name} după ${xf.name}`, sf ? `mărimea după ${sf.name}` : '', cf ? `culoarea după ${cf.name}` : ''].filter(Boolean).join(', ');
  const nameF = t.fields.find(f => f.type === 'text');
  const col = cf ? colorSeries(t, rows, c.split, findField, !c.style.empty) : null;
  out.series = col ? col.series : [{ key: 'p', label: `${yf.name} după ${xf.name}`, values: [] }];
  let skipped = 0;
  for (const r of rows) {
    const x = axisVal(xf, getVal(t, r, xf)), y = axisVal(yf, getVal(t, r, yf));
    const si = col ? col.of.get(r.id) : 0;
    if (x == null || y == null || si == null) { skipped++; continue; }
    const p = { x, y, s: si, id: r.id };
    if (sf) { const z = getVal(t, r, sf); if (typeof z === 'number' && isFinite(z)) p.z = z; }
    if (nameF) { const nm = r.data?.[nameF.id]; if (nm) p.label = String(nm); }
    out.points.push(p);
  }
  if (sf) out.sizeName = sf.name;
  const notes = [];
  if (skipped) notes.push(`${skipped} ${skipped === 1 ? 'înregistrare fără valori pe axe nu apare' : 'înregistrări fără valori pe axe nu apar'}`);
  if (out.points.length > SCATTER_DENSE) notes.push(`${out.points.length.toLocaleString('ro-RO')} puncte`);
  if (col?.rest) notes.push(`${OTHER_LABEL}: ${col.rest} valori ale câmpului ${cf.name}`);
  out.note = notes.join(' · ');
  if (c.style.trend === 'linear') {
    const fit = linearFit(out.points.map(p => [p.x, p.y]));
    if (fit) out.fit = fit; else out.trendNote = 'Tendința are nevoie de cel puțin două puncte cu valori X diferite.';
  } else if (c.style.trend !== 'none') out.trendNote = 'La dispersie, tendința este doar liniară.';
  return out;
}

// Câmpurile din alte tabele ale graficului care nu se mai găsesc -> textul notei (sau '').
function extLost(c, findField) {
  const ids = [c.cat?.fid, c.split?.fid, c.size, c.target?.kind === 'field' ? c.target.fid : '', ...c.values.flatMap(v => [v.fid, v.minus?.fid])];
  const n = ids.filter(id => isExtId(id) && !findField(id)).length;
  return n ? (n === 1 ? 'Un câmp din alt tabel nu mai există' : `${n} câmpuri din alte tabele nu mai există`) + ' (tabelul legat a fost șters sau legătura s-a schimbat); graficul se arată fără ' + (n === 1 ? 'el' : 'ele') + '.' : '';
}
// Graficul fără câmpurile pierdute: categoria / seriile devin „niciuna”, valorile pe un câmp pierdut devin numărul înregistrărilor.
function dropLost(c, findField) {
  const lost = id => isExtId(id) && !findField(id);
  return normChart({
    ...c,
    cat: lost(c.cat?.fid) ? null : c.cat, split: lost(c.split?.fid) ? null : c.split, size: lost(c.size) ? '' : c.size,
    target: c.target?.kind === 'field' && lost(c.target.fid) ? { ...c.target, fid: '' } : c.target,
    values: c.values.map(v => {
      const w = lost(v.fid) ? { ...v, fn: 'count', fid: '', name: v.name } : { ...v };
      if (lost(w.minus?.fid)) delete w.minus;
      return w;
    }),
  });
}

// Datele gata de desenat:
// { type, stack, title, subtitle, cats: [{ key, label, other?, empty? }],
//   series: [{ key, label, values, ids (id-urile înregistrărilor pe categorie), other?, as?, axis? }],
//   unit, fmt, unit2?, fmt2? (a doua axă), trends?: [{ s, label, values }], trendNote?,
//   axis, labels, legend, upGood, kpi?, note, n (înregistrări) }
export function chartData(t, rows, c, { findField = fieldFinder(t) } = {}) {
  c = normChart(c);
  rows = rows || [];
  // un câmp din alt tabel (R11 G6) care nu se mai găsește: tabelul legat șters, câmpul șters sau fără legătură
  const lost = extLost(c, findField);
  if (lost) {
    const d = chartData(t, rows, dropLost(c, findField), { findField });
    d.note = [d.note, lost].filter(Boolean).join(' · ');
    return d;
  }
  const unit = unitOf(c, findField);
  const base = {
    type: c.type, stack: ['line', 'combo', 'scatter', 'histogram', 'pareto', 'waterfall'].includes(c.type) ? 'none' : c.stack, title: c.style.title || c.name,
    unit, fmt: v => fmtUnit(unit, v), axis: c.style.axis, labels: c.style.labels, legend: c.style.legend,
    upGood: c.style.upGood, n: rows.length, note: '', cats: [], series: [],
  };
  if (c.type === 'scatter') return scatterData(t, rows, c, base, findField);
  let catF = c.cat ? findField(c.cat.fid) : null;
  const splitF = c.split ? findField(c.split.fid) : null;
  const round = ['pie', 'donut', 'kpi', 'gauge', 'calendar'].includes(c.type);
  const combo = c.type === 'combo';
  // Histograma: numărul înregistrărilor pe intervale egale ale unui câmp numeric (gruparea „interval”)
  const hist = c.type === 'histogram';
  let hw = 0, hx = null;
  if (hist) {
    if (!isNumField(catF)) { catF = null; base.note = 'Alege un câmp numeric pentru histogramă.'; }
    else {
      hx = rows.map(r => getVal(t, r, catF)).filter(v => typeof v === 'number' && isFinite(v));
      hw = c.cat.n > 0 ? c.cat.n : binWidth(hx, { int: catF.type === 'int' || catF.type === 'autonumber' });
      const span = hx.length ? Math.max(...hx) - Math.min(...hx) : 0;
      if (span / hw > 200) { hw = binWidth(hx); base.note = 'Intervalul ales e prea mic: s-a folosit ' + fmtNum(hw) + '.'; }
      base.binWidth = hw;
      base.unit = unitOf(c, findField, { fn: 'count' });
      base.fmt = v => fmtUnit(base.unit, v);
    }
  }
  // Pareto și cascadă: o singură valoare, fără serii pe un câmp; Pareto e mereu ordonat descrescător
  const pareto = c.type === 'pareto', wf = c.type === 'waterfall';
  if (pareto) c.sort = { by: 'value', dir: -1 };
  if (wf && !WATERFALL_FNS.includes(c.values[0].fn)) c.values = [{ ...c.values[0], fn: 'sum' }];
  const split = !round && !combo && !pareto && !wf && catF && splitF ? c.split : null;
  const measures = pareto || wf ? [c.values[0]] : hist ? [{ fn: 'count', fid: '' }] : split || round ? [c.values[0]] : c.values;
  const opt = { measures, findField };

  // subtitlul implicit spune ce arată graficul
  const what = measures.map(m => measureLabel(m, findField)).join(', ');
  base.subtitle = c.style.subtitle || [what, hist && catF ? `pe ${catF.name} (intervale de ${fmtNum(hw)})` : catF ? 'pe ' + groupLabel(c.cat, findField) : '', split ? 'câte o serie pe ' + groupLabel(split, findField) : ''].filter(Boolean).join(', ');

  // cifra-cheie și indicatorul: ultima perioadă față de cea dinainte (categoria = dată, grupată pe perioadă)
  if (c.type === 'kpi' || c.type === 'gauge') {
    const name = measureLabel(measures[0], findField);
    let k, lastRows = rows;
    if (!catF) {
      const all = aggregate(t, rows, { measures, findField });
      k = { name, value: plain(all.values[0]), label: '', prev: null, prevLabel: '' };
    } else {
      const tree = aggregate(t, rows, { groups: [{ ...c.cat }], measures, findField });
      const ks = tree.children.filter(x => !x.empty);
      const last = ks[ks.length - 1], prev = ks[ks.length - 2];
      lastRows = last?.rows || [];
      k = { name, value: last ? plain(last.values[0]) : null, label: last?.label || '',
        prev: prev ? plain(prev.values[0]) : null, prevLabel: prev?.label || '' };
    }
    if (c.type === 'gauge') {
      // ținta: un număr fix sau un câmp adunat pe aceeași perioadă (ex. „Bugetul lunii”)
      const tg = c.target;
      let target = null, tname = '';
      if (tg.kind === 'field') {
        const tf = tg.fid ? findField(tg.fid) : null;
        if (tf) { target = plain(aggregate(t, lastRows, { measures: [{ fn: tg.fn, fid: tf.id }], findField }).values[0]); tname = `${FN_LABELS[tg.fn]} ${tf.name}`; }
      } else target = tg.value;
      k.target = target; k.targetName = tname;
      k.bands = c.style.bands;
      if (!(target > 0)) base.note = 'Alege ținta indicatorului (un număr mai mare decât zero sau un câmp).';
    }
    return { ...base, kpi: k };
  }

  // harta calendar: o zi = un pătrat; ultimele N luni până la luna ultimei zile cu valoare
  if (c.type === 'calendar') {
    if (!isDateField(catF)) return { ...base, note: 'Alege un câmp dată pentru harta calendar.' };
    const tree = aggregate(t, rows, { groups: [{ fid: catF.id, by: 'day' }], measures, findField });
    const byDay = new Map(tree.children.filter(x => !x.empty).map(x => [x.key, x]));
    const out = { ...base, cats: [], series: [{ key: 'm0', label: measureLabel(measures[0], findField), values: [], ids: [] }] };
    if (!byDay.size) return { ...out, note: 'Nu sunt zile cu date.' };
    const lastKey = [...byDay.keys()].sort().pop();
    const [ly, lm] = lastKey.split('-').map(Number);
    const months = c.style.months;
    const start = Date.UTC(ly, lm - 1 - (months - 1), 1), end = Date.UTC(ly, lm, 0);
    let outside = 0;
    for (const k of byDay.keys()) { const d = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)); if (d < start) outside++; }
    for (let d = start; d <= end; d += DAYMS) {
      const iso = new Date(d).toISOString().slice(0, 10), n = byDay.get(iso);
      out.cats.push({ key: iso, label: show({ type: 'date' }, iso) });
      out.series[0].values.push(n ? plain(n.values[0]) : null);
      out.series[0].ids.push(n ? ids(n.rows) : []);
    }
    out.calendar = { start: new Date(start).toISOString().slice(0, 10), months };
    out.subtitle = c.style.subtitle || `${measureLabel(measures[0], findField)} pe zile (${catF.name}), ${out.cats[0].label} – ${out.cats[out.cats.length - 1].label}`;
    if (outside) out.note = `${outside} ${outside === 1 ? 'zi mai veche nu apare' : 'zile mai vechi nu apar'} (se arată ultimele ${months} luni)`;
    return out;
  }

  const dir = c.sort.dir;
  const groups = hist ? (catF ? [{ fid: catF.id, by: 'interval', n: hw, dir: 1, sortBy: 'key' }] : [])
    : catF ? [{ ...c.cat, dir, sortBy: c.sort.by === 'value' ? 0 : 'key' }] : [];
  if (split) groups.push({ ...split, dir: 1, sortBy: 'key' });
  const tree = aggregate(t, rows, { groups, measures, findField });
  let nodes = catF ? tree.children : [{ key: 'total', label: 'Total', rows, values: tree.values, children: [] }];
  const dropEmpty = !c.style.empty || c.type === 'line' || c.type === 'area' || c.type === 'combo' || hist || wf;
  if (dropEmpty) nodes = nodes.filter(x => !x.empty);
  if (hist && !catF) nodes = [];
  if (hist && nodes.length) {
    // toate intervalele dintre cel mai mic și cel mai mare, și cele fără înregistrări (aceeași cheie ca în aggregate.js)
    const byKey = new Map(nodes.map(x => [x.key, x]));
    const k0 = Math.floor(Math.min(...hx) / hw), k1 = Math.floor(Math.max(...hx) / hw);
    const dec = Math.max(0, -Math.floor(Math.log10(hw) + 1e-9));
    const lab = v => fmtNum(+v.toFixed(dec), null, dec);
    nodes = [];
    for (let k = k0; k <= k1; k++) {
      const lo = k * hw, n = byKey.get('i' + lo) || { key: 'i' + lo, rows: [], values: [0], children: [] };
      nodes.push({ ...n, label: `${lab(lo)}–${lab(lo + hw)}`, lo, hi: lo + hw });
    }
    const none = rows.length - hx.length;
    if (none) base.note = [base.note, `${none} ${none === 1 ? 'înregistrare fără valoare nu apare' : 'înregistrări fără valoare nu apar'}`].filter(Boolean).join(' · ');
  }
  // plăcinta și inelul: cel mult 8 felii (7 + „Altele”)
  const top = hist ? 0 : round ? (c.top > 0 ? Math.min(c.top, MAX_SERIES - 1) : nodes.length > MAX_SERIES ? MAX_SERIES - 1 : 0) : c.top;
  if (top > 0 && nodes.length > top) {
    nodes = topN(t, nodes, top, { ...opt, label: OTHER_LABEL });
    // „Altele” se împarte și el pe serii
    const o = nodes[nodes.length - 1];
    if (split) o.children = aggregate(t, o.rows, { groups: [{ ...split, dir: 1, sortBy: 'key' }], measures, findField }).children;
  }
  const cats = nodes.map(x => ({ key: x.key, label: x.label, ...(x.other ? { other: true } : {}), ...(x.empty ? { empty: true } : {}) }));

  let series;
  if (!split) {
    series = measures.map((m, i) => ({ key: 'm' + i, label: measureLabel(m, findField), values: nodes.map(x => plain(x.values[i])), ids: nodes.map(x => ids(x.rows)),
      // Combinat: prima serie e implicit coloană, celelalte linie; axa din stânga dacă nu se cere a doua
      ...(combo ? { as: m.as || (i === 0 ? 'column' : 'line'), axis: m.axis === 'y2' ? 'y2' : 'y' } : {}) }));
    if (combo) {
      const m2 = measures.find(m => m.axis === 'y2');
      if (m2 && measures.some(m => m.axis !== 'y2')) {
        const u2 = unitOf(c, findField, m2);
        base.unit2 = u2; base.fmt2 = v => fmtUnit(u2, v);
      } else series.forEach(sr => { sr.axis = 'y'; }); // toate pe a doua axă = una singură, în stânga
    }
  } else {
    // ordinea seriilor e a valorilor câmpului (culoarea rămâne a valorii, nu a locului în clasament)
    const all = aggregate(t, rows, { groups: [{ ...split, dir: 1, sortBy: 'key' }], measures, findField }).children.filter(x => !dropEmpty || !x.empty);
    let keep = all;
    if (all.length > MAX_SERIES) {
      const big = new Set([...all].sort((a, b) => (plain(b.values[0]) ?? -Infinity) - (plain(a.values[0]) ?? -Infinity)).slice(0, MAX_SERIES - 1).map(x => x.key));
      keep = all.filter(x => big.has(x.key));
    }
    const keys = new Set(keep.map(x => x.key));
    series = keep.map(sv => ({ key: sv.key, label: sv.label, values: nodes.map(n => plain(n.children.find(ch => ch.key === sv.key)?.values[0])), ids: nodes.map(n => ids(n.children.find(ch => ch.key === sv.key)?.rows)) }));
    if (keep.length < all.length) {
      series.push({ key: '\u0000altele', label: OTHER_LABEL, other: true, values: nodes.map(n => {
        const rest = n.children.filter(ch => !keys.has(ch.key) && (!dropEmpty || !ch.empty));
        if (!rest.length) return null;
        // procentul rămâne față de totalul general; celelalte se recalculează pe înregistrările adunate
        if (measures[0].fn === 'pct') return rest.reduce((s, x) => s + (plain(x.values[0]) || 0), 0);
        return plain(aggregate(t, [...new Set(rest.flatMap(x => x.rows))], opt).values[0]);
      }), ids: nodes.map(n => ids([...new Set(n.children.filter(ch => !keys.has(ch.key) && (!dropEmpty || !ch.empty)).flatMap(x => x.rows))])) });
      base.note = [base.note, `${OTHER_LABEL}: ${all.length - keep.length} valori ale câmpului ${splitF.name}`].filter(Boolean).join(' · ');
    }
  }
  // Pareto: a doua serie e procentul cumulat (linie, a doua axă 0–100 %); categoriile care fac 80 % sunt evidențiate
  if (pareto && series.length) {
    const vs = series[0].values.map(v => (v > 0 ? v : 0));
    const tot = vs.reduce((a, b) => a + b, 0);
    let acc = 0;
    const cum = vs.map(v => (tot ? ((acc += v) / tot) * 100 : null));
    series[0].as = 'column'; series[0].axis = 'y';
    series.push({ key: '\u0000cum', label: '% cumulat', values: cum, ids: series[0].ids, as: 'line', axis: 'y2' });
    base.unit2 = { dec: 1, prefix: '', suffix: ' %', pct: true };
    base.fmt2 = v => (v == null ? '' : fmtNum(v, 1) + ' %');
    const k = tot ? cum.findIndex(v => v >= PARETO_CUT - 1e-9) + 1 : 0;
    base.pareto = { cut: PARETO_CUT, k, n: cats.length };
    if (tot) base.note = [base.note, `${k} din ${cats.length} ${cats.length === 1 ? 'categorie' : 'categorii'} fac ${PARETO_CUT} % din total`].filter(Boolean).join(' · ');
    if (series[0].values.some(v => v < 0)) base.note = [base.note, 'valorile negative nu intră în Pareto'].join(' · ');
  }
  // Cascadă: fiecare categorie urcă sau coboară de la totalul de până atunci; la sfârșit, bara Total.
  // Cu „scade din total”, înregistrările cu valoarea aleasă a câmpului intră cu minus.
  if (wf && series.length) {
    const mi = c.values[0].minus, mf = mi ? findField(mi.fid) : null;
    if (mf) {
      const signed = rs => aggregate(t, rs, { groups: [{ fid: mf.id, by: 'value' }], measures, findField }).children
        .reduce((a, ch) => a + (plain(ch.values[0]) || 0) * (ch.label === mi.value ? -1 : 1), 0);
      series[0].values = nodes.map(n => signed(n.rows));
      base.subtitle = c.style.subtitle || `${base.subtitle}; ${mf.name} = ${mi.value} scade`;
    }
    const tot = series[0].values.reduce((a, v) => a + (v || 0), 0);
    cats.push({ key: '\u0000total', label: 'Total', total: true });
    series[0].values.push(tot);
    series[0].ids.push(ids([...new Set(nodes.flatMap(n => n.rows))]));
    base.upGood = c.style.upGood;
  }
  // linia de tendință: pe fiecare serie, doar cu categoriile în ordinea lor și fără stivuire
  if (c.style.trend !== 'none' && TREND_TYPES.includes(c.type)) {
    const skip = i => !!(cats[i].other || cats[i].empty);
    if (!catF || cats.filter((x, i) => !skip(i)).length < 2) base.trendNote = 'Tendința are nevoie de cel puțin două categorii.';
    else if (c.sort.by === 'value') base.trendNote = 'Tendința se arată doar cu ordinea „după categorie”.';
    else if (base.stack !== 'none') base.trendNote = 'Tendința nu se arată pe serii stivuite.';
    else {
      const lab = TREND_LABELS[c.style.trend].toLowerCase();
      base.trends = series.map((sr, s) => (sr.other ? null : { s, label: `Tendință${series.length > 1 ? ' ' + sr.label : ''} (${lab})`, values: trendValues(sr.values, c.style.trend, skip) }))
        .filter(x => x && x.values);
    }
  }
  return { ...base, cats, series };
}

// Filtrul pe perioadă al panoului de bord (G5): înregistrările cu data câmpului fid între from și to (ISO, inclusiv).
// Înregistrările fără dată nu intră.
export function filterByDate(t, rows, fid, from, to) {
  const f = t.fields.find(x => x.id === fid);
  if (!f) return rows;
  return rows.filter(r => {
    const v = getVal(t, r, f);
    if (v == null || v === '') return false;
    const d = String(v).slice(0, 10);
    return (!from || d >= from) && (!to || d <= to);
  });
}

// Graficul complet pentru afișare: înregistrările sursei + datele. Selecția lipsă dă o notă, nu o eroare.
export function chartFor(t, recs, c, opts = {}) {
  const rows = chartRows(t, recs, c, opts);
  const d = chartData(t, rows || [], c, opts);
  if (rows == null) d.note = 'Selecția graficului nu mai există.';
  return d;
}
