// Definirea tipurilor de câmpuri, a proprietăților lor și a logicii de valori.
import { fmtNum, fmtDate, fmtDateTime, parseNum, uid, norm, pad } from './format.js';

export const GROUPS = ['De bază', 'Contact', 'Media / speciale', 'Calculate'];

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
  autonumber: { label: 'Auto-număr',        grp: 'Calculate' },
  formula:    { label: 'Formulă',           grp: 'Calculate' },
};

const has = list => t => list.includes(t);
const NUM = ['int', 'decimal', 'currency', 'autonumber', 'formula'];
const DATES = ['date', 'time', 'datetime'];

// Ce proprietăți are sens pentru fiecare tip.
export const can = {
  list: has(['text', 'int', 'decimal', 'currency', 'email', 'phone', 'url', 'barcode']),
  lookup: has(['text', 'int', 'decimal', 'currency', 'email', 'phone', 'url', 'barcode']),
  listEdit: t => !['autonumber', 'formula', 'photo', 'signature'].includes(t),
  suggest: has(['text', 'textarea', 'email', 'phone', 'url', 'barcode']),
  require: t => !['bool', 'autonumber', 'formula'].includes(t),
  readOnly: t => !['autonumber', 'formula'].includes(t),
  unique: has(['text', 'int', 'decimal', 'currency', 'email', 'phone', 'url', 'barcode', 'date', 'datetime']),
  minmax: has(['int', 'decimal', 'currency', 'date', 'time', 'datetime']),
  maxLength: has(['text', 'textarea']),
  decimals: has(['decimal', 'currency', 'formula']),
  affix: has(['int', 'decimal', 'formula']),
  sumavg: has(['int', 'decimal', 'currency', 'formula']),
  minmaxTotal: has([...NUM, ...DATES]),
};
export const isNumType = has(NUM);
export const isDateType = has(DATES);

export const DEF_LABELS = {
  none: 'Fără',
  fixed: 'Valoare fixă',
  previous: 'Valoarea din înregistrarea precedentă',
  now: 'Data / ora curentă',
};
export function defModes(t) {
  if (['photo', 'signature', 'autonumber', 'formula'].includes(t)) return ['none'];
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
    lookup: { on: false, tid: '', fid: '', combo: false, strict: false, show: [] },
    suggest: false,
    def: { mode: 'none', value: null },
    min: '', max: '', maxLength: '',
    showInList: true, decimals: '', prefix: '', suffix: '', currency: 'lei',
    // poziția în cardul listei: rând ('' = automat) și aliniere (left | center | right);
    // totaluri: aliniere și totNewRow (începe obligatoriu un rând nou în subsol)
    listRow: '', listAlign: 'left', listLabel: false, totAlign: 'left', totNewRow: false,
    // Da/Nu: 'switch' (comutator) sau 'checkbox' (casetă de bifare); listEdit: valoarea se poate edita direct din listă
    boolStyle: 'switch', listEdit: false,
    // group: subtitluri în listă după valoarea câmpului (un singur câmp pe tabel)
    // rules: evidențiere cu culori [{ op, a, b, bg, fg }] – prima regulă îndeplinită se aplică
    group: false, rules: [],
    totals: { count: false, sum: false, avg: false, min: false, max: false },
    formula: '',
  };
}

// Completează un câmp (ex. citit din fișier) cu proprietățile lipsă.
export function normField(f) {
  const d = newField(TYPES[f.type] ? f.type : 'text');
  return {
    ...d, ...f, type: d.type,
    list: { ...d.list, ...(f.list || {}) },
    lookup: { ...d.lookup, ...(f.lookup || {}) },
    def: { ...d.def, ...(f.def || {}) },
    totals: { ...d.totals, ...(f.totals || {}) },
  };
}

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
    case 'formula': return affix(f, fmtNum(v, f.decimals, 2));
    case 'currency': return fmtNum(v, f.decimals === '' ? 2 : f.decimals) + ' ' + (f.currency || 'lei');
    case 'autonumber': return String(v);
    case 'date': return fmtDate(v);
    case 'time': return String(v);
    case 'datetime': return fmtDateTime(v);
    case 'bool': return v ? 'Da' : 'Nu';
    case 'photo': return 'Imagine';
    case 'signature': return 'Semnat';
    default: return Array.isArray(v) ? v.join(', ') : String(v);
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

// ---- Formule
// Operatori: + - * / % ( ). Funcții: round(x; d), abs, min, max, sqrt, int.
// Referințe la câmpuri: [Nume câmp]. Separator de argumente: ;  Zecimale: , sau .
const FN = {
  round: (x, d = 0) => { const p = Math.pow(10, d); return Math.round(x * p) / p; },
  abs: Math.abs, sqrt: Math.sqrt, int: Math.trunc,
  min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
};

export function evalFormula(expr, resolve) {
  const s = String(expr || '');
  let i = 0;
  const err = m => { throw new Error(m); };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  function add() {
    let v = mul();
    for (;;) {
      ws();
      if (s[i] === '+') { i++; v += mul(); }
      else if (s[i] === '-') { i++; v -= mul(); }
      else return v;
    }
  }
  function mul() {
    let v = unary();
    for (;;) {
      ws();
      if (s[i] === '*' || s[i] === '×') { i++; v *= unary(); }
      else if (s[i] === '/' || s[i] === ':') { i++; v /= unary(); }
      else if (s[i] === '%') { i++; v %= unary(); }
      else return v;
    }
  }
  function unary() {
    ws();
    if (s[i] === '-') { i++; return -unary(); }
    if (s[i] === '+') { i++; return unary(); }
    return primary();
  }
  function primary() {
    ws();
    const c = s[i];
    if (c === '(') {
      i++; const v = add(); ws();
      if (s[i] !== ')') err('Lipsește „)”');
      i++; return v;
    }
    if (c === '[') {
      const j = s.indexOf(']', i);
      if (j < 0) err('Lipsește „]”');
      const name = s.slice(i + 1, j).trim();
      i = j + 1;
      return resolve(name);
    }
    let m = /^\d+([.,]\d+)?/.exec(s.slice(i));
    if (m) { i += m[0].length; return parseFloat(m[0].replace(',', '.')); }
    m = /^[a-zA-Z]+/.exec(s.slice(i));
    if (m) {
      const name = m[0].toLowerCase();
      i += m[0].length;
      if (!FN[name]) err(`Funcție necunoscută: ${m[0]}`);
      ws();
      if (s[i] !== '(') err(`Lipsește „(” după ${m[0]}`);
      i++;
      const args = [];
      ws();
      if (s[i] !== ')') {
        for (;;) {
          args.push(add()); ws();
          if (s[i] === ';') { i++; continue; }
          break;
        }
      }
      if (s[i] !== ')') err('Lipsește „)”');
      i++;
      return FN[name](...args);
    }
    err(i >= s.length ? 'Formula este incompletă' : `Caracter neașteptat: „${s[i]}”`);
  }
  const v = add();
  ws();
  if (i < s.length) err(`Caracter neașteptat: „${s[i]}”`);
  return Number.isFinite(v) ? v : null;
}

const dayNum = iso => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  let days = Date.UTC(y, m - 1, d) / 864e5;
  const t = /T(\d{2}):(\d{2})/.exec(iso);
  if (t) days += (+t[1] * 60 + +t[2]) / 1440;
  return days;
};

// Valoarea unui câmp într-o înregistrare (formulele se calculează pe loc).
export function getVal(t, rec, f, depth = 0) {
  if (f.relGet) return f.relGet(rec); // valoare asociată (din tabelul sursă al unui câmp „din alt tabel”)
  if (f.type !== 'formula') return rec.data[f.id];
  if (depth > 8) return null;
  try {
    return evalFormula(f.formula, name => {
      const g = t.fields.find(x => norm(x.name) === norm(name));
      if (!g || g.id === f.id) throw new Error('Câmp necunoscut: ' + name);
      const v = getVal(t, rec, g, depth + 1);
      if (isEmpty(v)) return 0;
      if (typeof v === 'number') return v;
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (g.type === 'date' || g.type === 'datetime') return dayNum(v);
      if (g.type === 'time') { const [h, m] = v.split(':').map(Number); return h + m / 60; }
      const n = parseNum(Array.isArray(v) ? v[0] : v);
      return n == null || isNaN(n) ? 0 : n;
    });
  } catch { return null; }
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
    const vals = rows.map(r => getVal(t, r, f)).filter(v => (f.type === 'bool' ? v === true : !isEmpty(v)));
    const items = [];
    if (T.count) items.push(['Nr.', String(vals.length)]);
    if (can.sumavg(f.type)) {
      const nums = vals.map(Number).filter(n => !isNaN(n));
      const sum = nums.reduce((a, b) => a + b, 0);
      if (T.sum) items.push(['Total', show(f, sum)]);
      if (T.avg) {
        const af = { ...f, type: f.type === 'int' ? 'decimal' : f.type, decimals: f.decimals === '' ? 2 : f.decimals };
        items.push(['Medie', nums.length ? show(af, sum / nums.length) : '–']);
      }
    }
    if (can.minmaxTotal(f.type) && (T.min || T.max)) {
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
  if (['photo', 'signature'].includes(srcF.type)) return [];
  return [show(srcF, v)];
}

// După copierea unor tabele cu id-uri noi: legăturile „valori din alt tabel” trec pe noile id-uri.
export function remapLookups(tables, idMap) {
  for (const t of tables) {
    for (const f of t.fields) if (f.lookup?.tid && idMap[f.lookup.tid]) f.lookup.tid = idMap[f.lookup.tid];
  }
}

// ---- Grupare în listă
export const groupField = t => t.fields.find(f => f.group && !['photo', 'signature'].includes(f.type)) || null;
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
