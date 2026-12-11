// Definirea tipurilor de câmpuri, a proprietăților lor și a logicii de valori.
import { migrateForm } from './sections.js';
import { fmtNum, fmtDate, fmtDateTime, parseNum, uid, norm, pad } from './format.js';
import { runRaw, castResult, parseFormula, formulaRefs, DateV, isoToDays } from './formula.js';

export const GROUPS = ['De bază', 'Contact', 'Media / speciale', 'Calculate', 'Structură'];

export const TYPES = {
  text:       { label: 'Text',              grp: 'De bază' },
  textarea:   { label: 'Text lung',         grp: 'De bază' },
  int:        { label: 'Număr întreg',      grp: 'De bază' },
  decimal:    { label: 'Număr zecimal',     grp: 'De bază' },
  currency:   { label: 'Monedă',            grp: 'De bază' },
  date:       { label: 'Dată',              grp: 'De bază' },
  time:       { label: 'Oră',               grp: 'De bază' },
  datetime:   { label: 'Dată și oră',       grp: 'De bază' },
  bool:       { label: 'Da / Nu',           grp: 'De bază' },
  email:      { label: 'Email',             grp: 'Contact' },
  phone:      { label: 'Telefon',           grp: 'Contact' },
  url:        { label: 'Link (URL)',        grp: 'Contact' },
  photo:      { label: 'Imagine / foto',    grp: 'Media / speciale' },
  gps:        { label: 'Locație GPS',       grp: 'Media / speciale' },
  signature:  { label: 'Semnătură',         grp: 'Media / speciale' },
  barcode:    { label: 'Cod de bare / QR',  grp: 'Media / speciale' },
  password:   { label: 'Parolă (criptată)', grp: 'Media / speciale' },
  autonumber: { label: 'Auto-număr',        grp: 'Calculate' },
  formula:    { label: 'Formulă',           grp: 'Calculate' },
  // subtabel: tabel intern legat de înregistrare; valoarea câmpului = numărul înregistrărilor din subtabel
  subtable:   { label: 'Subtabel',          grp: 'Structură' },
};

const has = list => t => list.includes(t);
const NUM = ['int', 'decimal', 'currency', 'autonumber', 'formula'];
const DATES = ['date', 'time', 'datetime'];

// Ce proprietăți are sens pentru fiecare tip.
export const can = {
  list: has(['text', 'int', 'decimal', 'currency', 'email', 'phone', 'url', 'barcode']),
  lookup: has(['text', 'int', 'decimal', 'currency', 'email', 'phone', 'url', 'barcode']),
  listEdit: t => !['autonumber', 'formula', 'photo', 'signature', 'password', 'subtable'].includes(t),
  suggest: has(['text', 'textarea', 'email', 'phone', 'url', 'barcode']),
  require: t => !['bool', 'autonumber', 'formula', 'subtable'].includes(t),
  readOnly: t => !['autonumber', 'formula', 'subtable'].includes(t),
  unique: has(['text', 'int', 'decimal', 'currency', 'email', 'phone', 'url', 'barcode', 'date', 'datetime']),
  minmax: has(['int', 'decimal', 'currency', 'date', 'time', 'datetime']),
  maxLength: has(['text', 'textarea']),
  decimals: has(['decimal', 'currency', 'formula']),
  calc: has(['int', 'decimal', 'currency']),
  affix: has(['int', 'decimal', 'formula']),
  sumavg: has(['int', 'decimal', 'currency', 'formula']),
  minmaxTotal: has([...NUM, ...DATES]),
};
// Tipul „efectiv” al unui câmp: formulele cu rezultat text / dată / Da-Nu se comportă ca acele tipuri
// (afișare, filtre, sortare, totaluri, export). Formula cu rezultat număr rămâne 'formula' (numerică).
const FRES_TYPE = { text: 'text', date: 'date', bool: 'bool' };
// Subtabelul se comportă ca un număr întreg (numărul înregistrărilor lui): filtre, sortare, totaluri, reguli.
export const ftype = f => (f?.type === 'subtable' ? 'int' : (f?.type === 'formula' && FRES_TYPE[f.fres]) || f?.type);
export const isNumType = has(NUM);
export const isDateType = has(DATES);

export const DEF_LABELS = {
  none: 'Fără',
  fixed: 'Valoare fixă',
  previous: 'Valoarea din înregistrarea precedentă',
  now: 'Data / ora curentă',
};
export function defModes(t) {
  if (['photo', 'signature', 'autonumber', 'formula', 'password', 'subtable'].includes(t)) return ['none'];
  if (t === 'gps') return ['none', 'previous', 'now'];
  const m = ['none', 'fixed', 'previous'];
  if (DATES.includes(t)) m.push('now');
  return m;
}

export function newField(type = 'text') {
  return {
    id: uid(), name: '', type, hint: '',
    required: false, readOnly: false, unique: false,
    list: { on: false, values: [], allowNew: true, multi: false },
    // valori din alt tabel al colecției: tid = tabelul sursă, fid = câmpul sursă,
    // combo = buton săgeată cu toate valorile, strict = sunt permise doar valorile găsite
    // show = câmpurile tabelului sursă afișate în listă lângă valoare (valori asociate)
    // allowAdd = la completare, o valoare nouă se poate adăuga ca înregistrare în tabelul sursă (buton +)
    lookup: { on: false, tid: '', fid: '', combo: false, strict: false, show: [], allowAdd: false },
    suggest: false,
    def: { mode: 'none', value: null },
    min: '', max: '', maxLength: '',
    showInList: true, decimals: '', prefix: '', suffix: '', currency: 'lei',
    // poziția în cardul listei: rând ('' = automat) și aliniere (left | center | right);
    // totaluri: aliniere și totNewRow (începe obligatoriu un rând nou în subsol)
    listRow: '', listAlign: 'left', listLabel: false, totAlign: 'left', totNewRow: false,
    // Da/Nu: 'switch' (comutator) sau 'checkbox' (casetă de bifare); listEdit: valoarea se poate edita direct din listă
    boolStyle: 'switch', listEdit: false,
    // calc: butonul calculatorului lângă căsuță (Număr întreg, Număr zecimal, Monedă) – C9
    calc: false,
    // group: subtitluri în listă după valoarea câmpului (un singur câmp pe tabel)
    // rules: evidențiere cu culori [{ op, a, b, bg, fg }] – prima regulă îndeplinită se aplică
    group: false, rules: [],
    totals: { count: false, sum: false, avg: false, min: false, max: false },
    // fres: tipul rezultatului formulei (number | text | date | bool)
    formula: '', fres: 'number',
    // ---- Etapa 2 (proprietăți definite dinainte, folosite pe măsură ce apar tipurile noi)
    // tab: înregistrările se împart pe taburi după valoarea câmpului (un singur câmp pe tabel)
    // rulesRow: culorile regulilor se aplică întregii înregistrări (un singur câmp pe tabel)
    tab: false, rulesRow: false,
    // Alegere (tipul „Alegere” din design): on = câmpul e un câmp de alegere. Tipul câmpului (text, număr, monedă…)
    // rămâne tipul valorii. Sursa: lista proprie (list: values, multi, allowNew) sau alt tabel (lookup).
    // style = dropdown (listă de alegere) | search (căutare la tastare) | radio | checkbox (bife) | chips (etichete)
    // orient = h (valorile una după alta) | v (una sub alta); cats = categoriile, catOf = valoare normalizată -> categorie
    // colorOf = valoare normalizată -> culoare (eticheta colorată în listă, formular, taburi)
    choice: { on: false, style: 'dropdown', orient: 'h', cats: [], catOf: {}, colorOf: {} },
    password: { reveal: 'tap' },
    // Imagini: max = 0 înseamnă nelimitat; pdf = mărimea în PDF (presetare sau personalizată, în mm)
    images: { max: 0, pdf: { preset: 'small', w: 40, h: 30, fit: 'contain', perRow: 0 } },
    // Subtabel: tid = tabelul intern; cols = câmpurile lui arătate în subformular ([] = automat)
    sub: { tid: '', cols: [] },
  };
}

// Completează un câmp (ex. citit din fișier) cu proprietățile lipsă.
export function normField(f) {
  const d = newField(TYPES[f.type] ? f.type : 'text');
  const out = {
    ...d, ...f, type: d.type,
    list: { ...d.list, ...(f.list || {}) },
    lookup: { ...d.lookup, ...(f.lookup || {}) },
    def: { ...d.def, ...(f.def || {}) },
    totals: { ...d.totals, ...(f.totals || {}) },
    choice: { ...d.choice, ...(f.choice || {}) },
    password: { ...d.password, ...(f.password || {}) },
    images: { ...d.images, ...(f.images || {}), pdf: { ...d.images.pdf, ...(f.images?.pdf || {}) } },
    sub: { ...d.sub, ...(f.sub || {}) },
  };
  // câmpurile vechi cu „Alege din listă” sau „Valori din alt tabel” devin câmpuri Alegere (datele rămân la fel)
  if (can.list(out.type) && (out.list.on || out.lookup.on)) out.choice.on = true;
  if (out.choice.on && !can.list(out.type)) out.choice.on = false;
  if (out.choice.on && !out.list.on && !out.lookup.on) out.list.on = true;
  // valorile din alt tabel se aleg cu săgeată (combobox) sau prin căutare la tastare
  if (out.choice.on && out.lookup.on && !f.choice?.style) out.choice.style = out.lookup.combo ? 'dropdown' : 'search';
  return out;
}

// Câmp de alegere (din listă sau din alt tabel).
export const isChoice = f => !!f?.choice?.on && can.list(f.type);
// Alegere cu mai multe valori (doar pentru tipul valorii Text), din listă sau din alt tabel.
export const isMulti = f => isChoice(f) && f.type === 'text' && !!f.list?.multi;
// Categoria unei valori a listei ('' = fără categorie).
export const choiceCat = (f, label) => {
  const c = f.choice?.catOf?.[norm(label)] || '';
  return c && (f.choice.cats || []).includes(c) ? c : '';
};
// Culoarea unei valori a listei ('' = fără culoare) și culoarea textului potrivită pe ea.
export const choiceColor = (f, label) => (f?.choice?.on && f.choice.colorOf?.[norm(label)]) || '';
export function inkOn(bg) {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg || '');
  if (!m) return '#fff';
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? '#111' : '#fff';
}
// Paleta pentru valorile listei.
export const VALUE_COLORS = [
  ['#e53935', 'Roșu'], ['#fb8c00', 'Portocaliu'], ['#fdd835', 'Galben'], ['#7cb342', 'Verde deschis'], ['#2e7d32', 'Verde'],
  ['#00897b', 'Turcoaz'], ['#039be5', 'Albastru deschis'], ['#1e56c8', 'Albastru'], ['#5e35b1', 'Violet'], ['#8e24aa', 'Mov'],
  ['#d81b60', 'Roz'], ['#6d4c41', 'Maro'], ['#757575', 'Gri'], ['#263238', 'Negru'],
];

// Împarte elementele pe categorii: [{ cat, items }], întâi cele fără categorie, apoi în ordinea categoriilor.
// labelOf(item) = textul valorii (cheia categoriei).
export function choiceGroups(f, items, labelOf = x => x) {
  const cats = f.choice?.cats || [];
  const by = new Map([['', []], ...cats.map(c => [c, []])]);
  for (const it of items) by.get(choiceCat(f, labelOf(it))).push(it);
  return [...by.entries()].filter(([, a]) => a.length).map(([cat, a]) => ({ cat, items: a }));
}

// Afișările posibile pentru un câmp de alegere: [[cheie, etichetă]]
export function choiceStyles(f) {
  const multi = isMulti(f);
  const st = [['dropdown', multi ? 'Listă de alegere (bife într-o fereastră)' : 'Listă de alegere (săgeată)']];
  if (!multi) st.push(['search', 'Căutare la tastare (propuneri după 2 caractere)'], ['radio', 'Butoane radio (toate valorile afișate)']);
  else st.push(['checkbox', 'Casete de bifare (toate valorile afișate)'], ['chips', 'Etichete (cele alese, cu + și ×)']);
  return st;
}

// Completează un tabel (din baza de date sau din fișier) cu proprietățile lipsă.
// parentTid: tabelul master (subtabel intern); link: [{ pf, cf }] câmpurile de legătură master → copil
// forms: formularele și rapoartele tabelului [{ id, name, kind: 'screen' | 'report', sections, ... }] (sections.js); defForm: implicit ('' = automat)
export function normTable(t) {
  if (!t) return t;
  return {
    ...t,
    fields: (t.fields || []).map(normField),
    autoNext: t.autoNext || {},
    parentTid: t.parentTid || '',
    link: Array.isArray(t.link) ? t.link : [],
    forms: Array.isArray(t.forms) ? t.forms.map(migrateForm) : [], // pe secțiuni (sections.js); machetele vechi trec automat
    defForm: t.defForm || '',
    selections: Array.isArray(t.selections) ? t.selections : [], // selecțiile salvate (selections.js)
    charts: Array.isArray(t.charts) ? t.charts : [], // graficele salvate (charts.js)
  };
}

// Colecție: crypto = { salt, check } după setarea parolei principale (câmpurile Parolă), altfel null.
export const normColectie = c => (c ? { ...c, crypto: c.crypto || null } : c);

export const isEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length);

const affix = (f, s) => (f.prefix ? f.prefix + ' ' : '') + s + (f.suffix ? ' ' + f.suffix : '');

// Link Google Maps pentru o locație GPS („lat, long”); pe telefon se deschide în aplicația Google Maps.
// Textul care nu e o pereche de coordonate se caută ca adresă.
export function mapsUrl(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const m = s.match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  const q = m ? `${m[1].replace(',', '.')},${m[2].replace(',', '.')}` : s;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
}

// Valoare -> text afișat.
export function show(f, v) {
  if (isEmpty(v)) return '';
  switch (f.type) {
    case 'int': return affix(f, fmtNum(v, 0));
    case 'decimal': return affix(f, fmtNum(v, f.decimals));
    case 'formula':
      if (f.fres === 'text') return String(v);
      if (f.fres === 'date') return fmtDate(v);
      if (f.fres === 'bool') return v ? 'Da' : 'Nu';
      return affix(f, fmtNum(v, f.decimals, 2));
    case 'currency': return fmtNum(v, f.decimals === '' ? 2 : f.decimals) + ' ' + (f.currency || 'lei');
    case 'autonumber': return String(v);
    case 'date': return fmtDate(v);
    case 'time': return String(v);
    case 'datetime': return fmtDateTime(v);
    case 'bool': return v ? 'Da' : 'Nu';
    // parola criptată nu se arată niciodată; text = parolă decriptată pentru export, la cerere
    case 'password': return typeof v === 'string' ? v : '•••••';
    case 'photo': { const n = Array.isArray(v) ? v.length : 1; return n === 1 ? 'Imagine' : `${n} imagini`; }
    case 'signature': return 'Semnat';
    case 'subtable': return affix(f, String(v));
    // valorile multiple ale unui câmp Alegere „vertical” stau una sub alta (listă, partajare, PDF)
    default: return Array.isArray(v) ? v.join(f.choice?.on && f.choice.orient === 'v' ? '\n' : ', ') : String(v);
  }
}

// Valoare -> text brut (pentru conversii și editare).
export function toRaw(f, v) {
  if (isEmpty(v)) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'Da' : 'Nu';
  if (typeof v === 'number') return String(v);
  return String(v);
}

const sec = s => (s && s !== '00' ? ':' + s : '');

// Text introdus -> {value} sau {error}.
export function parseValue(f, raw) {
  if (raw == null) return { value: null };
  if (typeof raw !== 'string') raw = String(raw);
  const s = raw.trim();
  if (!s) return { value: null };
  switch (f.type) {
    case 'int':
    case 'autonumber': {
      const n = parseNum(s);
      if (isNaN(n) || !Number.isInteger(n)) return { error: 'Număr întreg invalid' };
      return { value: n };
    }
    case 'decimal':
    case 'currency':
    case 'formula': {
      const n = parseNum(s);
      if (isNaN(n)) return { error: 'Număr invalid' };
      return { value: n };
    }
    case 'date': {
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { value: s };
      const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
      if (m) return { value: `${m[3]}-${pad(m[2])}-${pad(m[1])}` };
      return { error: 'Dată invalidă' };
    }
    case 'time': {
      const m = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/.exec(s);
      if (m && +m[1] < 24 && +m[2] < 60) return { value: `${pad(m[1])}:${m[2]}${sec(m[3])}` };
      return { error: 'Oră invalidă' };
    }
    case 'datetime': {
      let m = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
      if (m) return { value: `${m[1]}T${pad(m[2])}:${m[3]}${sec(m[4])}` };
      m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})[ T]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/.exec(s);
      if (m) return { value: `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4])}:${m[5]}${sec(m[6])}` };
      m = /^(\d{4}-\d{2}-\d{2})$/.exec(s);
      if (m) return { value: `${m[1]}T00:00` };
      return { error: 'Dată/oră invalidă' };
    }
    case 'bool': {
      const n = norm(s);
      if (['da', 'true', '1', 'x', 'yes', 'y'].includes(n)) return { value: true };
      if (['nu', 'false', '0', 'no', 'n'].includes(n)) return { value: false };
      return { error: 'Valoare Da/Nu invalidă' };
    }
    case 'email':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { error: 'Adresă de email invalidă' };
      return { value: s };
    case 'photo':
    case 'signature':
      return s.startsWith('data:image') ? { value: s } : { error: 'Imagine invalidă' };
    case 'textarea':
      return { value: raw.replace(/\s+$/, '') };
    default:
      return { value: s };
  }
}


// ---- Subtabele: înregistrările copil, încărcate dinainte (subtable.js > loadSubs) ca valorile să se poată calcula pe loc.
// SUBS: idSubtabel -> { t: tabelul intern, by: Map(idMaster -> înregistrări copil, în ordinea adăugării) }
const SUBS = new Map();
export function setSubRows(ct, recs) {
  const by = new Map();
  for (const r of recs.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0))) {
    if (!r.pid) continue;
    (by.get(r.pid) || by.set(r.pid, []).get(r.pid)).push(r);
  }
  SUBS.set(ct.id, { t: ct, by });
}
export const subTable = tid => SUBS.get(tid)?.t || null;
// Înregistrările subtabelului pentru o înregistrare master (null dacă subtabelul nu e încărcat).
export function childRows(f, rec) {
  const s = SUBS.get(f.sub?.tid);
  if (!s) return null;
  return rec?.id ? s.by.get(rec.id) || [] : [];
}
// „Subtabel.Câmp” în formule -> { f: câmpul subtabel, ct, cf } sau null.
export function subRef(t, name) {
  const n = norm(name);
  for (const f of t.fields) {
    if (f.type !== 'subtable') continue;
    const pre = norm(f.name) + '.';
    if (!n.startsWith(pre)) continue;
    const ct = subTable(f.sub.tid);
    const cf = ct?.fields.find(x => norm(x.name) === n.slice(pre.length).trim());
    if (cf) return { f, ct, cf };
  }
  return null;
}

// Valoarea unui câmp într-o înregistrare (formulele se calculează pe loc).
export function getVal(t, rec, f, depth = 0) {
  if (f.relGet) return f.relGet(rec); // valoare asociată (din tabelul sursă al unui câmp „din alt tabel”)
  if (f.type === 'subtable') { const k = childRows(f, rec); return k ? k.length : null; }
  if (f.type !== 'formula') return rec.data[f.id];
  if (depth > 8) return null;
  try {
    return castResult(runRaw(f.formula, name => formulaRef(t, rec, f, name, depth)), f.fres || 'number');
  } catch { return null; }
}

// Rezultatul brut (netransformat) al unei formule, pentru editor. Aruncă eroarea, nu o ascunde.
export const formulaRaw = (t, rec, f) => runRaw(f.formula, name => formulaRef(t, rec, f, name, 0));

// Valoarea unui câmp folosit într-o formulă: numere, text, Da/Nu, date (DateV), ora ca număr de ore.
// t.fields -> Map(nume din formulă -> câmp | null); se reface dacă s-a schimbat numărul câmpurilor,
// iar un câmp găsit se verifică (poate fi redenumit pe loc în Design).
const BYNAME = new WeakMap();
const nameCache = (W, t) => {
  let m = W.get(t.fields);
  if (!m || m.len !== t.fields.length) { W.set(t.fields, m = new Map()); m.len = t.fields.length; }
  return m;
};
const fieldByName = (t, name) => {
  const m = nameCache(BYNAME, t);
  let c = m.get(name);
  if (!c || (c.g && c.g.name !== c.n)) {
    const g = t.fields.find(x => norm(x.name) === norm(name)) || null;
    m.set(name, c = { g, n: g?.name });
  }
  return c.g;
};
function formulaRef(t, rec, f, name, depth) {
  const g = fieldByName(t, name);
  if (!g) {
    // [Subtabel.Câmp]: valorile câmpului din înregistrările subtabelului (ex. SUM([Linii.Total]))
    const sr = subRef(t, name);
    if (!sr) throw new Error('Câmp necunoscut: ' + name);
    const rows = childRows(sr.f, rec) || [];
    return rows.map(r => {
      const v = getVal(sr.ct, r, sr.cf, depth + 1);
      const T = ftype(sr.cf);
      if (isEmpty(v)) return null;
      if (T === 'date' || T === 'datetime') { const d = isoToDays(v); return isNaN(d) ? null : new DateV(d); }
      return Array.isArray(v) ? v.join(', ') : v;
    }).filter(v => v != null);
  }
  if (g.id === f.id) throw new Error('Câmp necunoscut: ' + name);
  if (g.type === 'password') throw new Error('Câmpurile Parolă nu se pot folosi în formule');
  const v = getVal(t, rec, g, depth + 1);
  if (isEmpty(v)) return null;
  if (Array.isArray(v)) return v.map(x => show({ ...g, list: { on: false } }, x)).join(', ');
  const T = ftype(g);
  if (T === 'date' || T === 'datetime') { const d = isoToDays(v); return isNaN(d) ? null : new DateV(d); }
  if (T === 'time') { const [h, m] = String(v).split(':').map(Number); return h + m / 60; }
  return v;
}

// Pentru expresiile din formulare și rapoarte (expr.js): există câmpul (sau „Subtabel.Câmp”)? și valoarea lui.
export const hasField = (t, name) => !!fieldByName(t, name) || !!subRef(t, name);
export const exprFieldRef = (t, rec, name) => formulaRef(t, rec, { id: null }, name, 0);

// Verifică o formulă: sintaxa și numele câmpurilor. Întoarce null sau { message, pos }.
export function checkFormula(t, f, src) {
  try {
    const ast = parseFormula(src);
    for (const n of formulaRefs(ast)) {
      const g = t.fields.find(x => norm(x.name) === norm(n));
      if (!g && subRef(t, n)) continue;
      if (!g) return { message: `Câmp necunoscut: [${n}]`, pos: String(src).indexOf('[' + n) };
      if (g.id === f.id) return { message: 'Formula nu se poate folosi pe ea însăși', pos: String(src).indexOf('[' + n) };
    }
    return null;
  } catch (e) { return { message: e.message, pos: e.pos ?? null }; }
}

export function isIncomplete(t, rec) {
  return t.fields.some(f => f.required && can.require(f.type) && isEmpty(rec.data[f.id]));
}

const cmpRaw = (a, b) => (typeof a === 'number' && typeof b === 'number') ? a - b : String(a).localeCompare(String(b), 'ro', { numeric: true });

export function compareVals(a, b) {
  if (Array.isArray(a)) a = a.join(', ');
  if (Array.isArray(b)) b = b.join(', ');
  if (typeof a === 'boolean' || typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
  return cmpRaw(a, b);
}

export function equalVals(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return norm(toRaw(null, a)) === norm(toRaw(null, b));
  if (typeof a === 'string' && typeof b === 'string') return norm(a) === norm(b);
  return a === b;
}

// Totaluri pentru lista afișată.
export function computeTotals(t, rows) {
  const out = [];
  for (const f of t.fields) {
    const T = f.totals || {};
    if (!Object.values(T).some(Boolean)) continue;
    const vals = rows.map(r => getVal(t, r, f)).filter(v => (ftype(f) === 'bool' ? v === true : !isEmpty(v)));
    const items = [];
    if (T.count) items.push(['Nr.', String(vals.length)]);
    if (can.sumavg(ftype(f))) {
      const nums = vals.map(Number).filter(n => !isNaN(n));
      const sum = nums.reduce((a, b) => a + b, 0);
      if (T.sum) items.push(['Total', show(f, sum)]);
      if (T.avg) {
        const af = { ...f, type: f.type === 'int' ? 'decimal' : f.type, decimals: f.decimals === '' ? 2 : f.decimals };
        items.push(['Medie', nums.length ? show(af, sum / nums.length) : '–']);
      }
    }
    if (can.minmaxTotal(ftype(f)) && (T.min || T.max)) {
      const sorted = vals.slice().sort(cmpRaw);
      if (T.min) items.push(['Min', sorted.length ? show(f, sorted[0]) : '–']);
      if (T.max) items.push(['Max', sorted.length ? show(f, sorted[sorted.length - 1]) : '–']);
    }
    if (items.length) out.push({ field: f, items });
  }
  return out;
}

// ---- Valori din alt tabel
// Valoarea din tabelul sursă -> textele propuse (numerele fără unități, ca să poată fi preluate de orice tip).
export function lookupTexts(srcF, v) {
  if (isEmpty(v)) return [];
  if (Array.isArray(v)) return v.flatMap(x => lookupTexts(srcF, x));
  if (typeof v === 'number') return [String(v).replace('.', ',')];
  if (typeof v === 'boolean') return [v ? 'Da' : 'Nu'];
  if (['photo', 'signature', 'password'].includes(srcF.type)) return [];
  return [show(srcF, v)];
}

// După copierea unor tabele cu id-uri noi: legăturile „valori din alt tabel” trec pe noile id-uri.
export function remapLookups(tables, idMap) {
  for (const t of tables) {
    for (const f of t.fields) {
      if (f.sub?.tid && idMap[f.sub.tid]) f.sub.tid = idMap[f.sub.tid]; // subtabelul copiat împreună cu tabelul
      // sursa face parte din tabelele copiate: trece pe noul id; colecția și numele vechi nu mai sunt valabile
      if (f.lookup?.tid && idMap[f.lookup.tid]) { f.lookup.tid = idMap[f.lookup.tid]; f.lookup.cid = ''; f.lookup.names = null; }
    }
    // subformularele / subrapoartele (links.js) din machetele copiate: trec pe noile id-uri de tabel
    for (const fm of t.forms || []) {
      const secs = [...Object.values(fm.sections || {}), ...(fm.groups || []).flatMap(g => [g.header, g.footer])];
      for (const it of secs.flatMap(x => x?.items || [])) {
        if (it.kind === 'subform' && it.ref?.tid && idMap[it.ref.tid]) it.ref = { ...it.ref, tid: idMap[it.ref.tid], cid: '' };
      }
    }
  }
}

// ---- Grupare în listă
export const groupField = t => t.fields.find(f => f.group && !['photo', 'signature', 'password', 'subtable'].includes(f.type)) || null;
const groupKey = (f, v) => (isEmpty(v) ? '' : norm(show(f, v)));

// Împarte rândurile (deja sortate) pe grupuri: [{ key, label, value, rows }].
// Grupurile sunt în ordine crescătoare a valorii; cele fără valoare la final. În grup se păstrează ordinea primită.
export function groupRows(t, rows, gf = groupField(t)) {
  if (!gf) return null;
  const map = new Map();
  for (const r of rows) {
    const v = getVal(t, r, gf);
    const k = groupKey(gf, v);
    if (!map.has(k)) map.set(k, { key: k, label: isEmpty(v) ? '' : show(gf, v), value: isEmpty(v) ? null : v, rows: [] });
    map.get(k).rows.push(r);
  }
  return [...map.values()].sort((a, b) => {
    if (!a.key || !b.key) return !a.key && !b.key ? 0 : !a.key ? 1 : -1;
    return compareVals(a.value, b.value) || a.label.localeCompare(b.label, 'ro');
  });
}
// Cheia grupului unei înregistrări (aceeași ca în groupRows).
export const recordGroupKey = (t, r, gf = groupField(t)) => (gf ? groupKey(gf, getVal(t, r, gf)) : null);
