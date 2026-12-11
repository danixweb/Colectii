// Grafice (etapa 3, R1.1–R1.2): modelul salvat în tabel (t.charts) și datele gata de desenat.
// Datele vin din motorul de grupare (aggregate.js) și nu depind de locul unde se afișează graficul
// (ecran, raport, formular). Desenul îl face chartdraw.js.
//
// Grafic: {
//   id, name, type: 'column' | 'bar' | 'line' | 'area' | 'combo' | 'pie' | 'donut' | 'kpi',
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
//   created }
import { uid, fmtNum } from './format.js';
import { ftype } from './fields.js';
import { aggregate, topN, FN_LABELS, BY_LABELS } from './aggregate.js';
import { selectionRows } from './selections.js';

export const CHART_TYPES = ['column', 'bar', 'line', 'area', 'combo', 'pie', 'donut', 'kpi'];
export const TYPE_LABELS = { column: 'Coloane', bar: 'Bare', line: 'Linie', area: 'Arie', combo: 'Combinat', pie: 'Plăcintă', donut: 'Inel', kpi: 'Cifră-cheie' };
export const TRENDS = ['none', 'linear', 'ma3', 'ma6', 'ma12'];
export const TREND_LABELS = { none: 'Fără', linear: 'Liniară', ma3: 'Medie mobilă (3)', ma6: 'Medie mobilă (6)', ma12: 'Medie mobilă (12)' };
// tipurile care pot avea linie de tendință (categoriile pe axa orizontală, în ordinea lor)
export const TREND_TYPES = ['column', 'line', 'area', 'combo'];
export const STACK_LABELS = { none: 'alăturate', stacked: 'stivuite', percent: 'stivuite 100%' };
export const CHART_FNS = ['count', 'sum', 'avg', 'min', 'max', 'pct'];
export const MAX_SERIES = 8; // câte culori are paleta; seriile în plus intră în „Altele”
export const OTHER_LABEL = 'Altele';

const str = v => (typeof v === 'string' ? v : '');
const numOr = (v, d = null) => (v === '' || v == null || !isFinite(+v) ? d : +v);
const grp = g => (g && g.fid ? { fid: String(g.fid), by: g.by || 'value', n: numOr(g.n, 0) } : null);

export function normChart(c) {
  const type = CHART_TYPES.includes(c?.type) ? c.type : 'column';
  const src = c?.source || {};
  const values = (Array.isArray(c?.values) ? c.values : [])
    .filter(v => CHART_FNS.includes(v?.fn))
    .map(v => ({ fn: v.fn, fid: v.fid ? String(v.fid) : '', ...(str(v.name) ? { name: v.name } : {}),
      ...(['column', 'line'].includes(v.as) ? { as: v.as } : {}), ...(v.axis === 'y2' ? { axis: 'y2' } : {}) }))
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
    },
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

// Datele gata de desenat:
// { type, stack, title, subtitle, cats: [{ key, label, other?, empty? }],
//   series: [{ key, label, values, ids (id-urile înregistrărilor pe categorie), other?, as?, axis? }],
//   unit, fmt, unit2?, fmt2? (a doua axă), trends?: [{ s, label, values }], trendNote?,
//   axis, labels, legend, upGood, kpi?, note, n (înregistrări) }
export function chartData(t, rows, c, { findField = id => t.fields.find(x => x.id === id) } = {}) {
  c = normChart(c);
  rows = rows || [];
  const unit = unitOf(c, findField);
  const base = {
    type: c.type, stack: c.type === 'line' || c.type === 'combo' ? 'none' : c.stack, title: c.style.title || c.name,
    unit, fmt: v => fmtUnit(unit, v), axis: c.style.axis, labels: c.style.labels, legend: c.style.legend,
    upGood: c.style.upGood, n: rows.length, note: '', cats: [], series: [],
  };
  const catF = c.cat ? findField(c.cat.fid) : null, splitF = c.split ? findField(c.split.fid) : null;
  const round = ['pie', 'donut', 'kpi'].includes(c.type);
  const combo = c.type === 'combo';
  const split = !round && !combo && catF && splitF ? c.split : null;
  const measures = split || round ? [c.values[0]] : c.values;
  const opt = { measures, findField };

  // subtitlul implicit spune ce arată graficul
  const what = measures.map(m => measureLabel(m, findField)).join(', ');
  base.subtitle = c.style.subtitle || [what, catF ? 'pe ' + groupLabel(c.cat, findField) : '', split ? 'câte o serie pe ' + groupLabel(split, findField) : ''].filter(Boolean).join(', ');

  // cifra-cheie: ultima perioadă față de cea dinainte (categoria = dată, grupată pe perioadă)
  if (c.type === 'kpi') {
    const name = measureLabel(measures[0], findField);
    if (!catF) {
      const all = aggregate(t, rows, { measures, findField });
      return { ...base, kpi: { name, value: plain(all.values[0]), label: '', prev: null, prevLabel: '' } };
    }
    const tree = aggregate(t, rows, { groups: [{ ...c.cat }], measures, findField });
    const ks = tree.children.filter(x => !x.empty);
    const last = ks[ks.length - 1], prev = ks[ks.length - 2];
    return { ...base, kpi: {
      name, value: last ? plain(last.values[0]) : null, label: last?.label || '',
      prev: prev ? plain(prev.values[0]) : null, prevLabel: prev?.label || '',
    } };
  }

  const dir = c.sort.dir;
  const groups = catF ? [{ ...c.cat, dir, sortBy: c.sort.by === 'value' ? 0 : 'key' }] : [];
  if (split) groups.push({ ...split, dir: 1, sortBy: 'key' });
  const tree = aggregate(t, rows, { groups, measures, findField });
  let nodes = catF ? tree.children : [{ key: 'total', label: 'Total', rows, values: tree.values, children: [] }];
  const dropEmpty = !c.style.empty || c.type === 'line' || c.type === 'area' || c.type === 'combo';
  if (dropEmpty) nodes = nodes.filter(x => !x.empty);
  // plăcinta și inelul: cel mult 8 felii (7 + „Altele”)
  const top = round ? (c.top > 0 ? Math.min(c.top, MAX_SERIES - 1) : nodes.length > MAX_SERIES ? MAX_SERIES - 1 : 0) : c.top;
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
      base.note = `${OTHER_LABEL}: ${all.length - keep.length} valori ale câmpului ${splitF.name}`;
    }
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

// Graficul complet pentru afișare: înregistrările sursei + datele. Selecția lipsă dă o notă, nu o eroare.
export function chartFor(t, recs, c, opts = {}) {
  const rows = chartRows(t, recs, c, opts);
  const d = chartData(t, rows || [], c, opts);
  if (rows == null) d.note = 'Selecția graficului nu mai există.';
  return d;
}
