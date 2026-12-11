// Grupare pe mai multe niveluri și agregare (etapa 3, R0.2) – folosit de grafice (R1) și de rapoarte (R6).
//
// aggregate(t, rows, { groups, measures, findField }) -> arbore:
//   { key: null, label: 'Total', level: 0, rows, values, children: [nod…] }
//   nod = { key, label, sortVal, empty, level, rows, values, children }
// groups: [{ fid, by, n, dir, sortBy }] – cel mult MAX_LEVELS niveluri
//   by:     'value' (fiecare valoare) | 'prefix' (primele n caractere) | 'interval' (n unități, numere)
//           | 'day' | 'week' (ISO) | 'month' | 'quarter' | 'year' (date)
//   dir:    1 crescător | -1 descrescător
//   sortBy: 'key' (implicit: după valoarea grupei) | indexul unei măsuri (după totalul ei, ex. „cele mai mari”)
// measures: [{ fn, fid }] – fn: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'distinct' | 'pct'
//   count fără fid = numărul înregistrărilor; cu fid = valorile completate
//   pct = procent din totalul general (al sumei câmpului sau, fără fid, al numărului de înregistrări)
// O înregistrare cu mai multe valori (Alegere multiplă) intră în grupa fiecărei valori.
// Grupa „(fără valoare)” e mereu ultima.
import { show, getVal, isEmpty, compareVals, ftype } from './fields.js';
import { norm, fmtNum, pad } from './format.js';

export const MAX_LEVELS = 4;
export const BY_LABELS = {
  value: 'fiecare valoare', prefix: 'primele caractere', interval: 'interval',
  day: 'zi', week: 'săptămână', month: 'lună', quarter: 'trimestru', year: 'an',
};
export const FN_LABELS = { count: 'Număr', sum: 'Sumă', avg: 'Medie', min: 'Minim', max: 'Maxim', distinct: 'Valori distincte', pct: 'Procent din total' };
const LUNI = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sep.', 'oct.', 'nov.', 'dec.'];
export const NONE_LABEL = '(fără valoare)';

// Tipul câmpului pentru grupare (formulele după tipul rezultatului, Subtabel = număr).
const isDateF = f => ['date', 'datetime'].includes(ftype(f));
const isNumF = f => ['int', 'decimal', 'currency', 'autonumber', 'formula'].includes(ftype(f)); // formula = rezultat număr

// Grupările posibile pentru un câmp.
export function bysFor(f) {
  if (isDateF(f)) return ['day', 'week', 'month', 'quarter', 'year', 'value'];
  if (isNumF(f)) return ['value', 'interval'];
  if (ftype(f) === 'bool') return ['value'];
  return ['value', 'prefix'];
}

// ---- Cheile de grupare ale unei valori: [{ key, label, sortVal }]
const DAY = 864e5;
const ymdOf = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v)); return m ? [+m[1], +m[2], +m[3]] : null; };
// Săptămâna ISO: luni–duminică; săptămâna 1 conține prima joi a anului.
function isoWeek(y, m, d) {
  const t = Date.UTC(y, m - 1, d);
  const wd = (new Date(t).getUTCDay() + 6) % 7; // 0 = luni
  const thu = t + (3 - wd) * DAY;
  const wy = new Date(thu).getUTCFullYear();
  const w = 1 + Math.floor((thu - Date.UTC(wy, 0, 1)) / (7 * DAY));
  return [wy, w];
}
function dateKey(v, by) {
  const p = ymdOf(v);
  if (!p) return null;
  const [y, m, d] = p;
  switch (by) {
    case 'year': return { key: String(y), label: String(y), sortVal: y };
    case 'quarter': { const q = Math.ceil(m / 3); return { key: `${y}-T${q}`, label: `T${q} ${y}`, sortVal: y * 10 + q }; }
    case 'month': return { key: `${y}-${pad(m)}`, label: `${LUNI[m - 1]} ${y}`, sortVal: y * 100 + m };
    case 'week': { const [wy, w] = isoWeek(y, m, d); return { key: `${wy}-S${pad(w)}`, label: `săpt. ${w} ${wy}`, sortVal: wy * 100 + w }; }
    default: return { key: `${y}-${pad(m)}-${pad(d)}`, label: `${pad(d)}.${pad(m)}.${y}`, sortVal: y * 10000 + m * 100 + d };
  }
}
function keysOf(f, v, g) {
  if (isEmpty(v)) return [{ key: '', label: NONE_LABEL, sortVal: null, empty: true }];
  const vals = Array.isArray(v) ? v : [v];
  const out = [];
  for (const x of vals) {
    if (isEmpty(x)) continue;
    let k = null;
    if (['day', 'week', 'month', 'quarter', 'year'].includes(g.by)) k = dateKey(x, g.by);
    else if (g.by === 'interval' && typeof x === 'number') {
      const n = Math.abs(+g.n) || 1, lo = Math.floor(x / n) * n;
      k = { key: 'i' + lo, label: `${fmtNum(lo)} – ${fmtNum(lo + n)}`, sortVal: lo };
    } else if (g.by === 'prefix') {
      const s = show({ ...f, list: { on: false } }, x).trim().slice(0, Math.max(1, +g.n || 1));
      k = { key: norm(s), label: s.toLocaleUpperCase('ro-RO'), sortVal: norm(s) };
    }
    if (!k) {
      const label = show({ ...f, list: { on: false } }, x);
      k = { key: norm(label), label, sortVal: x };
    }
    if (!out.some(o => o.key === k.key)) out.push(k);
  }
  return out.length ? out : [{ key: '', label: NONE_LABEL, sortVal: null, empty: true }];
}

// ---- Măsuri
const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
function measure(t, rows, m, f) {
  if (m.fn === 'count' && !f) return rows.length;
  if (m.fn === 'pct') return null; // se calculează după, față de total
  const vals = [];
  for (const r of rows) { const v = getVal(t, r, f); if (!isEmpty(v)) vals.push(v); }
  switch (m.fn) {
    case 'count': return vals.length;
    case 'distinct': return new Set(vals.map(v => norm(show(f, v)))).size;
    case 'sum': { let s = 0; for (const v of vals) s += num(v) ?? 0; return s; }
    case 'avg': { const ns = vals.map(num).filter(x => x != null); return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null; }
    case 'min': case 'max': {
      let best = null;
      for (const v of vals) if (best == null || compareVals(v, best) * (m.fn === 'min' ? -1 : 1) > 0) best = v;
      return best;
    }
    default: return null;
  }
}
// baza procentului: suma câmpului sau numărul înregistrărilor
const pctBase = (t, rows, f) => (f ? measure(t, rows, { fn: 'sum' }, f) : rows.length);

export function aggregate(t, rows, { groups = [], measures = [], findField = id => t.fields.find(x => x.id === id) } = {}) {
  const levels = groups.slice(0, MAX_LEVELS).map(g => ({ ...g, f: findField(g.fid) })).filter(g => g.f);
  const ms = measures.map(m => ({ ...m, f: m.fid ? findField(m.fid) : null }));
  const totalBase = ms.map(m => (m.fn === 'pct' ? pctBase(t, rows, m.f) : null));
  const values = rs => ms.map((m, i) => {
    if (m.fn !== 'pct') return measure(t, rs, m, m.f);
    const base = totalBase[i];
    return base ? (pctBase(t, rs, m.f) / base) * 100 : null;
  });
  // cheile de grupare se calculează o singură dată pentru fiecare valoare distinctă a nivelului
  // (o dată se repetă pe multe înregistrări: textul afișat, normalizarea și perioada nu se refac)
  const keyCache = levels.map(() => new Map());
  const keysFor = (li, r) => {
    const g = levels[li], v = getVal(t, r, g.f);
    if (v !== null && typeof v === 'object') return keysOf(g.f, v, g); // valori multiple: fără cache
    let k = keyCache[li].get(v);
    if (!k) { k = keysOf(g.f, v, g); keyCache[li].set(v, k); }
    return k;
  };
  const build = (rs, li) => {
    if (li >= levels.length) return [];
    const g = levels[li];
    const map = new Map();
    for (const r of rs) {
      for (const k of keysFor(li, r)) {
        let n = map.get(k.key);
        if (!n) { n = { ...k, empty: !!k.empty, level: li + 1, rows: [] }; map.set(k.key, n); }
        n.rows.push(r);
      }
    }
    const nodes = [...map.values()];
    for (const n of nodes) { n.values = values(n.rows); n.children = build(n.rows, li + 1); }
    const dir = g.dir === -1 ? -1 : 1;
    const byM = Number.isInteger(g.sortBy) && g.sortBy >= 0 && g.sortBy < ms.length ? g.sortBy : null;
    nodes.sort((a, b) => {
      if (a.empty || b.empty) return a.empty && b.empty ? 0 : a.empty ? 1 : -1;
      const c = byM != null ? compareVals(a.values[byM] ?? -Infinity, b.values[byM] ?? -Infinity) : compareVals(a.sortVal, b.sortVal);
      return c * dir || a.label.localeCompare(b.label, 'ro');
    });
    return nodes;
  };
  return { key: null, label: 'Total', level: 0, rows, values: values(rows), children: build(rows, 0) };
}

// Primele n grupe (de pe un nivel); restul se adună într-o grupă „Altele” (pentru grafice).
// Valorile grupei „Altele” se recalculează pe înregistrările ei (o medie nu e suma mediilor).
export function topN(t, nodes, n, { measures = [], findField = id => t.fields.find(x => x.id === id), label = 'Altele' } = {}) {
  if (!(n > 0) || nodes.length <= n) return nodes;
  const keep = nodes.slice(0, n), rest = nodes.slice(n);
  const rows = [...new Set(rest.flatMap(x => x.rows))];
  const other = aggregate(t, rows, { measures, findField });
  // procentul rămâne față de totalul general: suma procentelor grupelor adunate
  measures.forEach((m, i) => { if (m.fn === 'pct') other.values[i] = rest.reduce((s, x) => s + (x.values[i] || 0), 0); });
  return [...keep, { key: '\u0000altele', label, sortVal: null, empty: false, other: true, level: rest[0].level, rows, values: other.values, children: [] }];
}
