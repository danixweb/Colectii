// Calculul rândurilor listei, într-o singură succesiune folosită de listă, formular (navigare), partajare și export:
//   înregistrări → căutare → filtre → (taburi: numărare) → tabul activ → sortare → grupare
// Fără interfață, ca să poată fi testat separat.
import { show, toRaw, isEmpty, getVal, compareVals, equalVals, groupRows, ftype } from './fields.js';
import { norm } from './format.js';

const DATE_TYPES = ['date', 'datetime'];
const MEDIA = ['photo', 'signature'];

// ---- Căutare și filtre
export function searchRows(t, rows, q) {
  q = norm(String(q || '').trim());
  if (!q) return rows;
  // textul tuturor câmpurilor, normalizat o singură dată pe înregistrare; separatorul împiedică
  // potrivirea peste granița dintre două câmpuri
  return rows.filter(r => norm(t.fields.map(f => show(f, getVal(t, r, f))).join('\u0001')).includes(q));
}

export function matchFilter(t, r, fl) {
  const f = t.fields.find(x => x.id === fl.fid);
  if (!f) return true;
  const v = getVal(t, r, f);
  switch (fl.op) {
    case 'empty': return isEmpty(v);
    case 'notempty': return !isEmpty(v);
    case 'true': return v === true;
    case 'false': return v !== true;
    case 'contains': return !isEmpty(v) && norm(show(f, v)).includes(norm(toRaw(f, fl.a)));
    case 'eq':
      if (isEmpty(v)) return false;
      if (Array.isArray(v)) return v.some(x => equalVals(x, fl.a));
      return equalVals(v, fl.a);
    case 'gte': return !isEmpty(v) && compareVals(v, fl.a) >= 0;
    case 'lte': return !isEmpty(v) && compareVals(v, fl.a) <= 0;
    case 'between': return !isEmpty(v) && (isEmpty(fl.a) || compareVals(v, fl.a) >= 0) && (isEmpty(fl.b) || compareVals(v, fl.b) <= 0);
    default: return true;
  }
}

export const filterRows = (t, rows, filters) => (filters || []).reduce((rs, fl) => rs.filter(r => matchFilter(t, r, fl)), rows);

// ---- Taburi (un singur câmp pe tabel). O înregistrare cu valori multiple apare în tabul fiecărei valori.
// Cheia tabului: valoarea afișată, normalizată; '' = „(fără valoare)”. vs.tab null / undefined = „Toate”.
export const tabField = t => t.fields.find(f => f.tab && !MEDIA.includes(f.type) && f.type !== 'password') || null;
const tabKeysOf = (t, r, f) => {
  const v = getVal(t, r, f);
  if (isEmpty(v)) return [''];
  return (Array.isArray(v) ? v : [v]).map(x => norm(show({ ...f, list: { on: false } }, x)));
};

// Taburile pentru rândurile date: [{ key, label, value, count }] în ordinea valorilor, „(fără valoare)” la final.
export function tabList(t, rows, f = tabField(t)) {
  if (!f) return null;
  const map = new Map();
  for (const r of rows) {
    const v = getVal(t, r, f);
    const vals = isEmpty(v) ? [null] : Array.isArray(v) ? v : [v];
    for (const x of vals) {
      const key = x == null ? '' : norm(show({ ...f, list: { on: false } }, x));
      if (!map.has(key)) map.set(key, { key, label: x == null ? '' : show({ ...f, list: { on: false } }, x), value: x, count: 0 });
      map.get(key).count++;
    }
  }
  // valorile dintr-o listă: în ordinea listei (cele care nu sunt în listă, după ele)
  const listed = f.list?.on || f.choice?.on ? (f.list?.values || []).map(x => norm(show({ ...f, list: { on: false } }, x))) : [];
  const pos = k => { const i = listed.indexOf(k); return i < 0 ? Infinity : i; };
  return [...map.values()].sort((a, b) => {
    if (!a.key || !b.key) return !a.key && !b.key ? 0 : !a.key ? 1 : -1;
    const pa = pos(a.key), pb = pos(b.key);
    if (pa !== pb) return pa < pb ? -1 : 1;
    return compareVals(a.value, b.value) || a.label.localeCompare(b.label, 'ro');
  });
}

export function tabRows(t, rows, key, f = tabField(t)) {
  if (!f || key == null) return rows;
  return rows.filter(r => tabKeysOf(t, r, f).includes(key));
}

// ---- Sortare. sort: null (cele mai noi primele) | { fid: '_seq' } | { fid, dir: 1 | -1, md (lună și zi) }
// findField(id): câmpul după id, inclusiv valorile asociate (câmpuri virtuale).
export function sortRows(t, rows, sort, findField = id => t.fields.find(x => x.id === id)) {
  rows = rows.slice();
  if (!sort) return rows.sort((a, b) => (b.seq || 0) - (a.seq || 0));
  if (sort.fid === '_seq') return rows.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const f = findField(sort.fid);
  if (!f) return rows;
  // md: după lună și zi (MM.DD), fără an — ex. aniversări; la egalitate decide anul / ora
  const md = sort.md && DATE_TYPES.includes(ftype(f));
  const pairs = rows.map(r => { const v = getVal(t, r, f); return [r, md && !isEmpty(v) ? String(v).slice(5, 10) + '|' + String(v).slice(0, 4) + String(v).slice(10) : v]; });
  pairs.sort((A, B) => {
    const ea = isEmpty(A[1]), eb = isEmpty(B[1]);
    if (ea || eb) return ea && eb ? 0 : ea ? 1 : -1;
    return compareVals(A[1], B[1]) * (sort.dir || 1) || (A[0].seq || 0) - (B[0].seq || 0);
  });
  return pairs.map(p => p[0]);
}

// Tot calculul listei. vs = starea listei { q, filters, sort, tab }.
// -> { rows (în ordinea afișată), groups (sau null), tabs (sau null), tab (cheia tabului activ sau null) }
export function computeView(t, recs, vs, { findField } = {}) {
  // vs.ids: doar aceste înregistrări (selecție fixă salvată)
  if (vs.ids) { const keep = new Set(vs.ids); recs = recs.filter(r => keep.has(r.id)); }
  let rows = filterRows(t, searchRows(t, recs, vs.q), vs.filters);
  const tabs = tabList(t, rows);
  // tabul ales nu mai există (ex. ultima înregistrare a lui a fost ștearsă): se arată „Toate”
  const tab = tabs && vs.tab != null && tabs.some(x => x.key === vs.tab) ? vs.tab : null;
  rows = sortRows(t, tabRows(t, rows, tab), vs.sort, findField);
  // grupare: întâi după câmpul grupat, apoi în ordinea de mai sus
  const groups = groupRows(t, rows);
  return { rows: groups ? groups.flatMap(g => g.rows) : rows, groups, tabs, tab };
}
