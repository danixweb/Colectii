// Câmpuri calculate: limbajul formulelor.
//
// Valori: numere, text ("între ghilimele"), date calendaristice, Da/Nu (DA, NU), gol.
// Operatori, de la prioritatea cea mai mică:
//   = <> < > <= >=   comparații (rezultat Da/Nu)
//   &                lipire de text
//   + -              adunare / scădere; dată + număr = dată; dată - dată = zile; text + text = lipire
//   * / %            înmulțire, împărțire, restul împărțirii
//   ^                putere
//   - (unar)
// Referințe la câmpuri: [Nume câmp]. Argumentele funcțiilor se despart cu „;”. Zecimale cu „,” sau „.”.
// Numele funcțiilor sunt ca în Excel (nu contează majusculele); descrierile din editor sunt în română.
import { fmtNum, norm, parseNum, pad } from './format.js';

// ---- Tipuri
export class DateV {
  constructor(days) { this.days = days; } // zile de la 1.1.1970 (cu fracțiune pentru oră)
}
const isDate = v => v instanceof DateV;
const isEmptyV = v => v == null || v === '';

export const isoToDays = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(iso));
  if (!m) return NaN;
  let d = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5;
  if (m[4]) d += (+m[4] * 60 + +m[5]) / 1440;
  return d;
};
const ymd = days => { const d = new Date(Math.floor(days) * 864e5); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
export const daysToIso = days => { const [y, m, d] = ymd(days); return `${y}-${pad(m)}-${pad(d)}`; };
const fromYmd = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
// Momentul „acum”: de obicei ceasul; în rapoarte, ora tipăririi (aceeași pe toate paginile), dată prin context.
let NOW_AT = null;
const nowDate = () => NOW_AT || new Date();
const todayDays = () => { const n = nowDate(); return fromYmd(n.getFullYear(), n.getMonth() + 1, n.getDate()); };

const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const ZILE = ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'];
const weekday = days => ((Math.floor(days) % 7) + 10) % 7 + 1; // 1 = luni … 7 = duminică (1.1.1970 a fost joi)

// ---- Conversii
class FErr extends Error {}
const fail = m => { throw new FErr(m); };

export function toNum(v) {
  if (isEmptyV(v)) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isDate(v)) return v.days;
  const n = parseNum(v);
  if (n == null) return 0;
  if (isNaN(n)) fail(`„${v}” nu este un număr`);
  return n;
}
export function toStr(v) {
  if (isEmptyV(v)) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? fmtNum(v, '', 10).replace(/\./g, '') : ''; // fără separator de mii
  if (typeof v === 'boolean') return v ? 'Da' : 'Nu';
  if (isDate(v)) { const [y, m, d] = ymd(v.days); return `${pad(d)}.${pad(m)}.${y}`; }
  return String(v);
}
export function toDate(v) {
  if (isEmptyV(v)) return null;
  if (isDate(v)) return v;
  if (typeof v === 'number') return new DateV(v);
  const s = String(v).trim();
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (m) return new DateV(fromYmd(+m[3], +m[2], +m[1]));
  const d = isoToDays(s);
  if (!isNaN(d)) return new DateV(d);
  return fail(`„${s}” nu este o dată`);
}
export function toBool(v) {
  if (isEmptyV(v)) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (isDate(v)) return true;
  const s = norm(v).trim();
  return !['nu', 'fals', 'false', '0'].includes(s);
}
const numOrNull = v => (Number.isFinite(v) ? v : null);

// ---- Funcții
// cat: categoria din editor; sig: cum se scrie; desc: ce face; ex: exemplu; lazy: argumentele se dau ca funcții
const F = {};
const def = (name, cat, sig, desc, ex, fn, o = {}) => { F[name] = { name, cat, sig, desc, ex, fn, ...o }; };
const nums = a => a.flat().filter(x => !isEmptyV(x)).map(toNum);
const roundTo = (x, d, mode) => {
  const p = Math.pow(10, Math.trunc(d || 0));
  const y = x * p;
  const r = mode === 'up' ? Math.sign(y) * Math.ceil(Math.abs(y) - 1e-9) : mode === 'down' ? Math.trunc(y) : Math.round(y + Math.sign(y) * 1e-9);
  return r / p;
};

// Matematice
def('ROUND', 'Matematice', 'ROUND(număr; zecimale)', 'Rotunjește la numărul de zecimale', 'ROUND([Preț] * 1,19; 2)', (x, d) => roundTo(toNum(x), toNum(d)), { min: 1, max: 2 });
def('ROUNDUP', 'Matematice', 'ROUNDUP(număr; zecimale)', 'Rotunjește în sus', 'ROUNDUP([Ore]; 0)', (x, d) => roundTo(toNum(x), toNum(d), 'up'), { min: 1, max: 2 });
def('ROUNDDOWN', 'Matematice', 'ROUNDDOWN(număr; zecimale)', 'Rotunjește în jos (taie zecimalele)', 'ROUNDDOWN([Medie]; 1)', (x, d) => roundTo(toNum(x), toNum(d), 'down'), { min: 1, max: 2 });
def('INT', 'Matematice', 'INT(număr)', 'Partea întreagă', 'INT([Kg])', x => Math.trunc(toNum(x)), { min: 1, max: 1 });
def('ABS', 'Matematice', 'ABS(număr)', 'Valoarea absolută (fără semn)', 'ABS([Diferență])', x => Math.abs(toNum(x)), { min: 1, max: 1 });
def('SQRT', 'Matematice', 'SQRT(număr)', 'Radical', 'SQRT([Suprafață])', x => Math.sqrt(toNum(x)), { min: 1, max: 1 });
def('POWER', 'Matematice', 'POWER(număr; putere)', 'Ridicare la putere (la fel ca ^)', 'POWER([Latura]; 2)', (x, y) => Math.pow(toNum(x), toNum(y)), { min: 2, max: 2 });
def('MOD', 'Matematice', 'MOD(număr; împărțitor)', 'Restul împărțirii', 'MOD([Nr]; 2)', (x, y) => { const b = toNum(y); return b ? toNum(x) - b * Math.floor(toNum(x) / b) : null; }, { min: 2, max: 2 });
def('SUM', 'Matematice', 'SUM(a; b; …)', 'Suma valorilor (cele goale contează 0)', 'SUM([Luni]; [Marți]; [Miercuri])', (...a) => nums(a).reduce((s, x) => s + x, 0), { min: 1 });
def('AVERAGE', 'Matematice', 'AVERAGE(a; b; …)', 'Media valorilor completate', 'AVERAGE([Nota 1]; [Nota 2]; [Nota 3])', (...a) => { const n = nums(a); return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null; }, { min: 1 });
def('MIN', 'Matematice', 'MIN(a; b; …)', 'Cea mai mică valoare', 'MIN([Ofertă 1]; [Ofertă 2])', (...a) => { const n = nums(a); return n.length ? Math.min(...n) : null; }, { min: 1 });
def('MAX', 'Matematice', 'MAX(a; b; …)', 'Cea mai mare valoare', 'MAX(0; [Sold])', (...a) => { const n = nums(a); return n.length ? Math.max(...n) : null; }, { min: 1 });
def('COUNT', 'Matematice', 'COUNT(a; b; …)', 'Câte valori sunt completate. În subsolul unui raport / formular: COUNT([Câmp]) sau COUNT(*) numără înregistrările', 'COUNT([Telefon]; [Email])', (...a) => a.flat().filter(x => !isEmptyV(x)).length, { min: 1 });
def('AVG', 'Matematice', 'AVG(a; b; …)', 'Media (la fel ca AVERAGE)', 'AVG([Nota 1]; [Nota 2])', (...a) => F.AVERAGE.fn(...a), { min: 1 });
def('PERCENT', 'Matematice', 'PERCENT(număr; procent)', 'Procent dintr-o valoare: număr × procent / 100', 'PERCENT([Preț]; 19)', (x, p) => toNum(x) * toNum(p) / 100, { min: 2, max: 2 });
def('PI', 'Matematice', 'PI()', 'Numărul π', 'PI() * [Raza] ^ 2', () => Math.PI, { min: 0, max: 0 });

// Date calendaristice
def('TODAY', 'Date', 'TODAY()', 'Data de azi', 'TODAY() - [Data]', () => new DateV(todayDays()), { min: 0, max: 0 });
def('NOW', 'Date', 'NOW()', 'Data și ora de acum', 'NOW()', () => { const n = nowDate(); return new DateV(todayDays() + (n.getHours() * 60 + n.getMinutes()) / 1440); }, { min: 0, max: 0 });
def('DATE', 'Date', 'DATE(an; lună; zi)', 'Construiește o dată; DATE() fără argumente = data de azi (în raport: data tipăririi)', 'DATE(YEAR(TODAY()); 12; 25)', (y, m, d) => (y === undefined ? new DateV(todayDays()) : new DateV(fromYmd(toNum(y), toNum(m), toNum(d)))), { min: 0, max: 3, alt: [0, 3] });
def('TIME', 'Date', 'TIME()', 'Ora de acum ca text (în raport: ora tipăririi)', '"Tipărit la " & TIME()', () => { const n = nowDate(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; }, { min: 0, max: 0 });
def('YEAR', 'Date', 'YEAR(dată)', 'Anul', 'YEAR([Data])', d => { d = toDate(d); return d ? ymd(d.days)[0] : null; }, { min: 1, max: 1 });
def('MONTH', 'Date', 'MONTH(dată)', 'Luna (1–12)', 'MONTH([Data])', d => { d = toDate(d); return d ? ymd(d.days)[1] : null; }, { min: 1, max: 1 });
def('DAY', 'Date', 'DAY(dată)', 'Ziua din lună (1–31)', 'DAY([Data])', d => { d = toDate(d); return d ? ymd(d.days)[2] : null; }, { min: 1, max: 1 });
def('WEEKDAY', 'Date', 'WEEKDAY(dată)', 'Ziua săptămânii: 1 = luni … 7 = duminică', 'WEEKDAY([Data]) >= 6', d => { d = toDate(d); return d ? weekday(d.days) : null; }, { min: 1, max: 1 });
def('DAYNAME', 'Date', 'DAYNAME(dată)', 'Ziua săptămânii în litere (luni…)', 'DAYNAME([Data])', d => { d = toDate(d); return d ? ZILE[weekday(d.days) - 1] : null; }, { min: 1, max: 1 });
def('MONTHNAME', 'Date', 'MONTHNAME(dată)', 'Luna în litere (ianuarie…)', 'MONTHNAME([Data])', d => { d = toDate(d); return d ? LUNI[ymd(d.days)[1] - 1] : null; }, { min: 1, max: 1 });
def('WEEKNUM', 'Date', 'WEEKNUM(dată)', 'Numărul săptămânii în an (ISO)', 'WEEKNUM([Data])', d => {
  d = toDate(d); if (!d) return null;
  const day = Math.floor(d.days), th = day - weekday(day) + 4; // joia din aceeași săptămână
  return Math.floor((th - fromYmd(ymd(th)[0], 1, 1)) / 7) + 1;
}, { min: 1, max: 1 });
def('ADDDAYS', 'Date', 'ADDDAYS(dată; zile)', 'Adună zile (sau scade, cu minus)', 'ADDDAYS([Emisă]; 30)', (d, n) => { d = toDate(d); return d ? new DateV(d.days + toNum(n)) : null; }, { min: 2, max: 2 });
const addMonths = (d, n) => {
  const [y, m, day] = ymd(d.days);
  const t = y * 12 + (m - 1) + Math.trunc(n), ny = Math.floor(t / 12), nm = t - ny * 12 + 1;
  const last = ymd(fromYmd(ny, nm + 1, 1) - 1)[2];
  return new DateV(fromYmd(ny, nm, Math.min(day, last)) + (d.days - Math.floor(d.days)));
};
def('ADDMONTHS', 'Date', 'ADDMONTHS(dată; luni)', 'Adună luni (ziua rămâne, sau ultima zi a lunii)', 'ADDMONTHS([Început]; 6)', (d, n) => { d = toDate(d); return d ? addMonths(d, toNum(n)) : null; }, { min: 2, max: 2 });
def('ADDYEARS', 'Date', 'ADDYEARS(dată; ani)', 'Adună ani', 'ADDYEARS([Emis]; 10)', (d, n) => { d = toDate(d); return d ? addMonths(d, toNum(n) * 12) : null; }, { min: 2, max: 2 });
def('ENDOFMONTH', 'Date', 'ENDOFMONTH(dată)', 'Ultima zi a lunii', 'ENDOFMONTH([Data])', d => { d = toDate(d); if (!d) return null; const [y, m] = ymd(d.days); return new DateV(fromYmd(y, m + 1, 1) - 1); }, { min: 1, max: 1 });
def('DAYS', 'Date', 'DAYS(de_la; până_la)', 'Zile între două date (până_la − de_la)', 'DAYS([Sosire]; [Plecare])', (a, b) => { a = toDate(a); b = toDate(b); return a && b ? Math.round(b.days - a.days) : null; }, { min: 2, max: 2 });
const fullMonths = (a, b) => {
  const [y1, m1, d1] = ymd(a.days), [y2, m2, d2] = ymd(b.days);
  let n = (y2 - y1) * 12 + (m2 - m1);
  if (n > 0 && d2 < d1) n--; else if (n < 0 && d2 > d1) n++;
  return n;
};
def('MONTHS', 'Date', 'MONTHS(de_la; până_la)', 'Luni complete între două date', 'MONTHS([Angajare]; TODAY())', (a, b) => { a = toDate(a); b = toDate(b); return a && b ? fullMonths(a, b) : null; }, { min: 2, max: 2 });
def('YEARS', 'Date', 'YEARS(de_la; până_la)', 'Ani împliniți între două date', 'YEARS([Angajare]; TODAY())', (a, b) => { a = toDate(a); b = toDate(b); return a && b ? Math.trunc(fullMonths(a, b) / 12) : null; }, { min: 2, max: 2 });
def('AGE', 'Date', 'AGE(dată_naștere)', 'Vârsta azi, în ani împliniți', 'AGE([Născut])', d => { d = toDate(d); return d ? Math.trunc(fullMonths(d, new DateV(todayDays())) / 12) : null; }, { min: 1, max: 1 });
def('WORKDAYS', 'Date', 'WORKDAYS(de_la; până_la)', 'Zile lucrătoare (luni–vineri), inclusiv capetele', 'WORKDAYS([Început]; [Sfârșit])', (a, b) => {
  a = toDate(a); b = toDate(b); if (!a || !b) return null;
  let x = Math.floor(a.days), y = Math.floor(b.days), sg = 1;
  if (y < x) { [x, y] = [y, x]; sg = -1; }
  let n = 0;
  const full = Math.floor((y - x + 1) / 7);
  n += full * 5;
  for (let d = x + full * 7; d <= y; d++) if (weekday(d) <= 5) n++;
  return n * sg;
}, { min: 2, max: 2 });
const nextAnniv = d => {
  const [, m, day] = ymd(d.days), t = todayDays(), y = ymd(t)[0];
  const at = yy => { const last = ymd(fromYmd(yy, m + 1, 1) - 1)[2]; return fromYmd(yy, m, Math.min(day, last)); };
  const a = at(y);
  return new DateV(a >= t ? a : at(y + 1));
};
def('NEXTANNIV', 'Date', 'NEXTANNIV(dată)', 'Următoarea aniversare (azi sau în viitor)', 'NEXTANNIV([Născut])', d => { d = toDate(d); return d ? nextAnniv(d) : null; }, { min: 1, max: 1 });
def('DAYSTOANNIV', 'Date', 'DAYSTOANNIV(dată)', 'Zile până la următoarea aniversare (0 = azi)', 'DAYSTOANNIV([Născut])', d => { d = toDate(d); return d ? Math.round(nextAnniv(d).days - todayDays()) : null; }, { min: 1, max: 1 });
def('FORMATDATE', 'Date', 'FORMATDATE(dată; "model")', 'Dată ca text. Model: ZZ zi, LL lună, LLLL luna în litere, ZZZZ ziua în litere, AAAA an, AA an scurt', 'FORMATDATE([Data]; "ZZ LLLL AAAA")', (d, f) => {
  d = toDate(d); if (!d) return null;
  const [y, m, day] = ymd(d.days);
  const map = { AAAA: String(y), AA: String(y).slice(-2), LLLL: LUNI[m - 1], LL: pad(m), ZZZZ: ZILE[weekday(d.days) - 1], ZZ: pad(day) };
  return toStr(f).replace(/AAAA|AA|LLLL|LL|ZZZZ|ZZ/g, k => map[k]);
}, { min: 2, max: 2 });

// FORMAT: modele de dată (d, dd, ddd, dddd, m, mm, mmm, mmmm, yy, yyyy, h, hh, nn, ss) sau de număr
// (0, 0,00, #.##0,00, 0%, cu text înainte / după), plus nume: lei, Monedă, Standard, Fix, Procent, Da/Nu,
// Dată scurtă, Dată lungă, Oră scurtă.
const NAMED = {
  'lei': '#.##0,00 lei', 'moneda': '#.##0,00 lei', 'currency': '#.##0,00 lei', 'standard': '#.##0,00', 'fix': '0,00', 'fixed': '0,00',
  'procent': '0,00%', 'percent': '0,00%', 'data scurta': 'dd.mm.yyyy', 'short date': 'dd.mm.yyyy',
  'data lunga': 'd mmmm yyyy', 'long date': 'd mmmm yyyy', 'ora scurta': 'hh:nn', 'short time': 'hh:nn',
};
const LUNI3 = LUNI.map(x => x.slice(0, 3)), ZILE3 = ZILE.map(x => x.slice(0, 3));
function formatValue(v, f) {
  if (isEmptyV(v)) return '';
  const key = norm(f).trim();
  if (key === 'da/nu' || key === 'yes/no') return toBool(v) ? 'Da' : 'Nu';
  if (NAMED[key]) f = NAMED[key];
  if (!/[#0]/.test(f.replace(/"[^"]*"/g, ''))) {
    // model de dată / oră
    let d = isDate(v) ? v : typeof v === 'number' ? new DateV(v) : toDate(v);
    if (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim())) { const [hh, mm] = v.trim().split(':').map(Number); d = new DateV((hh * 60 + mm) / 1440); }
    const [y, m, day] = ymd(d.days), wd = weekday(d.days);
    const mins = Math.round((d.days - Math.floor(d.days)) * 1440), H = Math.floor(mins / 60) % 24, N = mins % 60;
    let afterH = false;
    return f.replace(/"([^"]*)"|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|nn|ss/gi, (k, lit) => {
      if (lit !== undefined) return lit;
      const t = k.toLowerCase();
      if (t === 'hh' || t === 'h') { afterH = true; return t === 'hh' ? pad(H) : String(H); }
      if ((t === 'mm' || t === 'm') && afterH) { afterH = false; return t === 'mm' ? pad(N) : String(N); }
      switch (t) {
        case 'yyyy': return String(y);
        case 'yy': return String(y).slice(-2);
        case 'mmmm': return LUNI[m - 1];
        case 'mmm': return LUNI3[m - 1];
        case 'mm': return pad(m);
        case 'm': return String(m);
        case 'dddd': return ZILE[wd - 1];
        case 'ddd': return ZILE3[wd - 1];
        case 'dd': return pad(day);
        case 'd': return String(day);
        case 'nn': afterH = false; return pad(N);
        case 'ss': return '00';
      }
      return k;
    });
  }
  // model de număr: partea numerică [#0.,]+ cu text înainte / după
  const n = toNum(v);
  const m = /[#0][#0.,]*/.exec(f);
  if (!m) return f.replace(/"/g, '');
  const core = m[0], pre = f.slice(0, m.index).replace(/"/g, ''), post = f.slice(m.index + core.length).replace(/"/g, '');
  const ci = core.lastIndexOf(','), dec = ci < 0 ? 0 : core.length - ci - 1;
  const pct = post.trim().startsWith('%');
  const x = pct ? n * 100 : n;
  let txt = fmtNum(x, dec);
  if (!core.includes('.')) txt = txt.replace(/\./g, '');
  return pre + txt + post;
}

// Text
def('CONCAT', 'Text', 'CONCAT(a; b; …)', 'Lipește texte (la fel ca &)', 'CONCAT([Prenume]; " "; [Nume])', (...a) => a.map(toStr).join(''), { min: 1 });
def('LEN', 'Text', 'LEN(text)', 'Numărul de caractere', 'LEN([Cod])', s => toStr(s).length, { min: 1, max: 1 });
def('UPPER', 'Text', 'UPPER(text)', 'Litere mari', 'UPPER([Nume])', s => toStr(s).toLocaleUpperCase('ro'), { min: 1, max: 1 });
def('LOWER', 'Text', 'LOWER(text)', 'Litere mici', 'LOWER([Email])', s => toStr(s).toLocaleLowerCase('ro'), { min: 1, max: 1 });
def('PROPER', 'Text', 'PROPER(text)', 'Prima literă a fiecărui cuvânt mare', 'PROPER([Nume])', s => toStr(s).toLocaleLowerCase('ro').replace(/(^|[\s\-'’.])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('ro')), { min: 1, max: 1 });
def('TRIM', 'Text', 'TRIM(text)', 'Scoate spațiile de la capete și pe cele duble', 'TRIM([Adresă])', s => toStr(s).trim().replace(/\s+/g, ' '), { min: 1, max: 1 });
def('LEFT', 'Text', 'LEFT(text; n)', 'Primele n caractere', 'LEFT([CNP]; 1)', (s, n) => [...toStr(s)].slice(0, Math.max(0, toNum(n))).join(''), { min: 2, max: 2 });
def('RIGHT', 'Text', 'RIGHT(text; n)', 'Ultimele n caractere', 'RIGHT([Telefon]; 4)', (s, n) => { const a = [...toStr(s)], k = Math.max(0, toNum(n)); return k ? a.slice(-k).join('') : ''; }, { min: 2, max: 2 });
def('MID', 'Text', 'MID(text; început; n)', 'n caractere începând cu poziția dată (de la 1)', 'MID([CNP]; 2; 2)', (s, a, n) => [...toStr(s)].slice(Math.max(0, toNum(a) - 1), Math.max(0, toNum(a) - 1) + Math.max(0, toNum(n))).join(''), { min: 3, max: 3 });
def('FIND', 'Text', 'FIND(caută; text)', 'Poziția unde apare (de la 1), 0 dacă lipsește; fără majuscule/diacritice', 'FIND("@"; [Email])', (q, s) => norm(toStr(s)).indexOf(norm(toStr(q))) + 1, { min: 2, max: 2 });
def('CONTAINS', 'Text', 'CONTAINS(text; caută)', 'Da dacă textul conține ce cauți (fără majuscule/diacritice)', 'CONTAINS([Observații]; "urgent")', (s, q) => norm(toStr(s)).includes(norm(toStr(q))), { min: 2, max: 2 });
def('SUBSTITUTE', 'Text', 'SUBSTITUTE(text; vechi; nou)', 'Înlocuiește peste tot', 'SUBSTITUTE([Telefon]; " "; "")', (s, a, b) => { const x = toStr(a); return x ? toStr(s).split(x).join(toStr(b)) : toStr(s); }, { min: 3, max: 3 });
def('WORD', 'Text', 'WORD(text; n)', 'Cuvântul n (cu minus: numărat de la final)', 'WORD([Nume complet]; -1)', (s, n) => { const w = toStr(s).trim().split(/\s+/).filter(Boolean), k = Math.trunc(toNum(n)); return (k > 0 ? w[k - 1] : k < 0 ? w[w.length + k] : '') || ''; }, { min: 2, max: 2 });
def('INITIALS', 'Text', 'INITIALS(text)', 'Inițialele cuvintelor', 'INITIALS([Nume])', s => toStr(s).trim().split(/[\s\-]+/).filter(Boolean).map(w => [...w][0].toLocaleUpperCase('ro') + '.').join(''), { min: 1, max: 1 });
def('REPT', 'Text', 'REPT(text; n)', 'Repetă textul de n ori', 'REPT("★"; [Stele])', (s, n) => toStr(s).repeat(Math.max(0, Math.min(1000, Math.trunc(toNum(n))))), { min: 2, max: 2 });
def('TEXT', 'Text', 'TEXT(număr; zecimale)', 'Număr ca text, cu separatori (1.234,50)', 'TEXT([Suma]; 2) & " lei"', (x, d) => fmtNum(toNum(x), d === undefined ? '' : toNum(d)), { min: 1, max: 2 });
def('FORMAT', 'Text', 'FORMAT(valoare; "model")', 'Valoare ca text după model: "dd.mm.yyyy", "d mmmm yyyy", "hh:nn", "0", "0,00", "#.##0,00", "0%", "lei", "Da/Nu"', 'FORMAT([Suma]; "#.##0,00 lei")', (v, f) => formatValue(v, toStr(f)), { min: 2, max: 2 });
def('PADLEFT', 'Text', 'PADLEFT(text; lungime; "0")', 'Completează la stânga până la lungimea dată', 'PADLEFT([Nr]; 5; "0")', (s, n, c) => toStr(s).padStart(toNum(n), c === undefined ? '0' : toStr(c) || ' '), { min: 2, max: 3 });
def('VALUE', 'Text', 'VALUE(text)', 'Transformă textul în număr', 'VALUE(LEFT([Cod]; 3))', s => toNum(s), { min: 1, max: 1 });

// Logice
def('IF', 'Logice', 'IF(condiție; dacă_da; dacă_nu)', 'Alege o valoare după condiție', 'IF([Suma] > 1000; "mare"; "mică")', (c, a, b) => (toBool(c()) ? a() : b === undefined ? null : b()), { min: 2, max: 3, lazy: true });
def('IIF', 'Logice', 'IIF(condiție; dacă_da; dacă_nu)', 'La fel ca IF (numele din Access)', 'IIF([Plătit]; "achitat"; "de plată")', (c, a, b) => F.IF.fn(c, a, b), { min: 2, max: 3, lazy: true });
def('AND', 'Logice', 'AND(a; b; …)', 'Da dacă toate sunt adevărate', 'AND([Plătit]; [Livrat])', (...a) => a.every(toBool), { min: 1 });
def('OR', 'Logice', 'OR(a; b; …)', 'Da dacă măcar una e adevărată', 'OR([Urgent]; [Suma] > 5000)', (...a) => a.some(toBool), { min: 1 });
def('NOT', 'Logice', 'NOT(a)', 'Inversează Da/Nu', 'NOT([Plătit])', a => !toBool(a), { min: 1, max: 1 });
def('ISEMPTY', 'Logice', 'ISEMPTY(valoare)', 'Da dacă valoarea lipsește', 'ISEMPTY([Telefon])', a => isEmptyV(a), { min: 1, max: 1 });
def('IFEMPTY', 'Logice', 'IFEMPTY(valoare; altfel)', 'Valoarea, sau alta dacă lipsește', 'IFEMPTY([Poreclă]; [Prenume])', (a, b) => { const v = a(); return isEmptyV(v) ? b() : v; }, { min: 2, max: 2, lazy: true });
def('IFERROR', 'Logice', 'IFERROR(valoare; altfel)', 'Valoarea, sau alta dacă apare o eroare (ex. împărțire la 0)', 'IFERROR([A] / [B]; 0)', (a, b) => { try { const v = a(); return typeof v === 'number' && !Number.isFinite(v) ? b() : v; } catch (e) { if (e instanceof FErr) return b(); throw e; } }, { min: 2, max: 2, lazy: true });
def('CHOOSE', 'Logice', 'CHOOSE(n; a; b; c; …)', 'Alege a n-a valoare din listă', 'CHOOSE([Trimestru]; "I"; "II"; "III"; "IV")', (n, ...a) => { const k = Math.trunc(toNum(n())); return k >= 1 && k <= a.length ? a[k - 1]() : null; }, { min: 2, lazy: true });

export const FUNCTIONS = F;
export const CATEGORIES = ['Matematice', 'Date', 'Text', 'Logice'];
const CONST = { DA: true, NU: false, TRUE: true, FALSE: false, ADEVARAT: true, FALS: false };

// ---- Analiză (text -> arbore). Erorile au poziția (pos) pentru editor.
export class FormulaError extends Error {
  constructor(msg, pos) { super(msg); this.pos = pos; }
}
const cacheAst = new Map();

export function parseFormula(src) {
  const key = String(src ?? '');
  if (cacheAst.has(key)) { const c = cacheAst.get(key); if (c instanceof Error) throw c; return c; }
  try {
    const ast = parse(key);
    if (cacheAst.size > 500) cacheAst.clear();
    cacheAst.set(key, ast);
    return ast;
  } catch (e) { cacheAst.set(key, e); throw e; }
}

function parse(s) {
  let i = 0;
  const err = (m, p = i) => { throw new FormulaError(m, p); };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const peek = (...ops) => { ws(); for (const o of ops) if (s.startsWith(o, i)) return o; return null; };
  function cmp() {
    let a = cat();
    for (;;) {
      const o = peek('<=', '>=', '<>', '!=', '=', '<', '>');
      if (!o) return a;
      const p = i; i += o.length;
      a = { k: 'op', o: o === '!=' ? '<>' : o, a, b: cat(), p };
    }
  }
  function cat() {
    let a = add();
    for (;;) { if (!peek('&')) return a; const p = i++; a = { k: 'op', o: '&', a, b: add(), p }; }
  }
  function add() {
    let a = mul();
    for (;;) { const o = peek('+', '-'); if (!o) return a; const p = i++; a = { k: 'op', o, a, b: mul(), p }; }
  }
  function mul() {
    let a = pow();
    for (;;) {
      const o = peek('*', '×', '/', ':', '%');
      if (!o) return a;
      const p = i++;
      a = { k: 'op', o: o === '×' ? '*' : o === ':' ? '/' : o, a, b: pow(), p };
    }
  }
  function pow() {
    const a = unary();
    if (peek('^')) { const p = i++; return { k: 'op', o: '^', a, b: pow(), p }; }
    return a;
  }
  function unary() {
    if (peek('-')) { const p = i++; return { k: 'neg', a: unary(), p }; }
    if (peek('+')) { i++; return unary(); }
    return primary();
  }
  function primary() {
    ws();
    const p = i, c = s[i];
    if (c === undefined) err('Formula este incompletă');
    if (c === '(') {
      i++; const v = cmp();
      if (!peek(')')) err('Lipsește „)”');
      i++; return v;
    }
    if (c === '[') {
      const j = s.indexOf(']', i);
      if (j < 0) err('Lipsește „]” la numele câmpului');
      const name = s.slice(i + 1, j).trim();
      if (!name) err('Nume de câmp gol: []');
      i = j + 1;
      // [Subformular].[Control] (ca în Access): se citește ca „Subformular.Control”
      if (s[i] === '.' && s[i + 1] === '[') {
        const j2 = s.indexOf(']', i + 2);
        if (j2 < 0) err('Lipsește „]” la numele câmpului');
        const sub = s.slice(i + 2, j2).trim();
        if (!sub) err('Nume de câmp gol: []');
        i = j2 + 1;
        return { k: 'ref', name: name + '.' + sub, p, parts: [name, sub] };
      }
      return { k: 'ref', name, p };
    }
    if (c === '"' || c === '„' || c === '“' || c === '”') {
      const close = c === '„' ? /[”“"]/ : /["”“]/;
      let j = i + 1, out = '';
      for (;;) {
        if (j >= s.length) err('Lipsesc ghilimelele de închidere', p);
        if (close.test(s[j])) {
          if (s[j] === '"' && s[j + 1] === '"') { out += '"'; j += 2; continue; }
          break;
        }
        out += s[j++];
      }
      i = j + 1;
      return { k: 'lit', v: out, p };
    }
    let m = /^\d+([.,]\d+)?/.exec(s.slice(i));
    if (m) { i += m[0].length; return { k: 'lit', v: parseFloat(m[0].replace(',', '.')), p }; }
    m = /^[\p{L}_][\p{L}\d_]*/u.exec(s.slice(i));
    if (m) {
      const word = m[0], up = norm(word).toUpperCase();
      i += word.length;
      if (!peek('(')) {
        if (up in CONST) return { k: 'lit', v: CONST[up], p };
        err(F[up] ? `Lipsește „(” după ${word}` : `Necunoscut: „${word}” (numele câmpurilor se scriu între [ ])`, p);
      }
      const fn = F[up];
      if (!fn) err(`Funcție necunoscută: ${word}`, p);
      i++;
      const args = [];
      if (!peek(')')) {
        for (;;) {
          if (up === 'COUNT' && peek('*')) { const q = i; i++; if (!peek(')')) err('După COUNT(* urmează „)”'); args.push({ k: 'star', p: q }); break; }
          args.push(cmp());
          if (peek(';')) { i++; continue; }
          if (peek(',')) err('Argumentele se despart cu „;”');
          break;
        }
      }
      if (!peek(')')) err(`Lipsește „)” la ${fn.name}`);
      i++;
      if (fn.min != null && args.length < fn.min) err(`${fn.name} are nevoie de cel puțin ${fn.min} ${fn.min === 1 ? 'valoare' : 'valori'}: ${fn.sig}`, p);
      if (fn.max != null && args.length > fn.max) err(`${fn.name} primește cel mult ${fn.max} ${fn.max === 1 ? 'valoare' : 'valori'}: ${fn.sig}`, p);
      if (fn.alt && !fn.alt.includes(args.length)) err(`${fn.name} se scrie cu ${fn.alt.join(' sau ')} valori: ${fn.sig}`, p);
      return { k: 'fn', fn: up, args, p };
    }
    err(`Caracter neașteptat: „${c}”`);
  }
  if (!s.trim()) err('Formula este goală', 0);
  const ast = cmp();
  ws();
  if (i < s.length) err(s[i] === ')' ? 'Paranteză „)” în plus' : s[i] === ';' ? '„;” se folosește doar între argumentele unei funcții' : `Caracter neașteptat: „${s[i]}”`);
  return ast;
}

// Numele câmpurilor folosite în formulă.
export function formulaRefs(ast, out = []) {
  if (!ast) return out;
  if (ast.k === 'ref') out.push(ast.name);
  if (ast.a) formulaRefs(ast.a, out);
  if (ast.b) formulaRefs(ast.b, out);
  if (ast.args) ast.args.forEach(x => formulaRefs(x, out));
  return out;
}

// ---- Calcul
function numericPair(a, b) {
  const na = typeof a === 'number' || isEmptyV(a) || typeof a === 'boolean' || (typeof a === 'string' && !isNaN(parseNum(a)));
  const nb = typeof b === 'number' || isEmptyV(b) || typeof b === 'boolean' || (typeof b === 'string' && !isNaN(parseNum(b)));
  return na && nb;
}
function compare(a, b) {
  if (isDate(a) || isDate(b)) {
    if (isEmptyV(a) || isEmptyV(b)) return isEmptyV(a) && isEmptyV(b) ? 0 : isEmptyV(a) ? -1 : 1;
    return Math.sign(toDate(a).days - toDate(b).days);
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') return toBool(a) - toBool(b);
  if (numericPair(a, b) && !(isEmptyV(a) && isEmptyV(b))) {
    if (isEmptyV(a) !== isEmptyV(b) && (typeof a === 'string' || typeof b === 'string')) return isEmptyV(a) ? -1 : 1;
    return Math.sign(toNum(a) - toNum(b));
  }
  return Math.sign(toStr(a).localeCompare(toStr(b), 'ro', { sensitivity: 'base', numeric: true }));
}

// Totaluri pe domeniu (subsolul unui raport / formular, antetul unei grupe): SUM / COUNT / AVG / MIN / MAX
// cu un singur argument care folosește câmpuri se calculează pe toate înregistrările domeniului.
export const AGG = new Set(['SUM', 'COUNT', 'AVG', 'AVERAGE', 'MIN', 'MAX']);
const hasRef = n => !!n && (n.k === 'ref' || n.k === 'star' || hasRef(n.a) || hasRef(n.b) || (n.args || []).some(hasRef));
function aggregate(fnName, arg, env) {
  if (arg.k === 'star') return env.rows.length;
  const vals = [];
  for (const r of env.rows) {
    const v = ev(arg, env.rowRef(r), { ...env, rows: null });
    if (Array.isArray(v)) vals.push(...v.filter(x => !isEmptyV(x))); else if (!isEmptyV(v)) vals.push(v);
  }
  if (fnName === 'COUNT') return vals.length;
  if ((fnName === 'MIN' || fnName === 'MAX') && vals.length && vals.every(isDate)) {
    const d = vals.map(x => x.days);
    return new DateV(fnName === 'MIN' ? Math.min(...d) : Math.max(...d));
  }
  const ns = vals.map(toNum);
  if (fnName === 'SUM') return ns.reduce((s, x) => s + x, 0);
  if (!ns.length) return null;
  if (fnName === 'MIN') return Math.min(...ns);
  if (fnName === 'MAX') return Math.max(...ns);
  return ns.reduce((s, x) => s + x, 0) / ns.length;
}

function ev(n, ref, env) {
  switch (n.k) {
    case 'lit': return n.v;
    case 'ref': return ref(n.name, n.parts);
    case 'star': return fail('„*” se folosește doar în COUNT(*), într-un subsol sau antet de grupă');
    case 'neg': { const v = ev(n.a, ref, env); return isEmptyV(v) ? null : -toNum(v); }
    case 'fn': {
      if (env?.rows && AGG.has(n.fn) && n.args.length === 1 && hasRef(n.args[0])) return aggregate(n.fn, n.args[0], env);
      const fn = F[n.fn];
      const args = fn.lazy ? n.args.map(x => () => ev(x, ref, env)) : n.args.map(x => ev(x, ref, env));
      return fn.fn(...args);
    }
    case 'op': {
      const a = ev(n.a, ref, env), b = ev(n.b, ref, env);
      switch (n.o) {
        case '&': return toStr(a) + toStr(b);
        case '+':
          if (isDate(a) && !isDate(b)) return new DateV(a.days + toNum(b));
          if (isDate(b) && !isDate(a)) return new DateV(b.days + toNum(a));
          if (!numericPair(a, b)) return toStr(a) + toStr(b);
          return toNum(a) + toNum(b);
        case '-':
          if (isDate(a) && isDate(b)) return a.days - b.days;
          if (isDate(a)) return isEmptyV(b) ? a : new DateV(a.days - toNum(b));
          if (isDate(b) && isEmptyV(a)) return null;
          return toNum(a) - toNum(b);
        case '*': return toNum(a) * toNum(b);
        case '/': { const d = toNum(b); return d === 0 ? fail('Împărțire la zero') : toNum(a) / d; }
        case '%': { const d = toNum(b); return d === 0 ? fail('Împărțire la zero') : toNum(a) % d; }
        case '^': return Math.pow(toNum(a), toNum(b));
        case '=': return compare(a, b) === 0;
        case '<>': return compare(a, b) !== 0;
        case '<': return compare(a, b) < 0;
        case '>': return compare(a, b) > 0;
        case '<=': return compare(a, b) <= 0;
        case '>=': return compare(a, b) >= 0;
      }
    }
  }
  return null;
}

// Tipul rezultatului unui câmp calculat: number | text | date | bool
export const RESULT_TYPES = [['number', 'Număr'], ['text', 'Text'], ['date', 'Dată calendaristică'], ['bool', 'Da/Nu']];

// Valoarea brută (pentru detectarea tipului în editor). Aruncă FormulaError/Error la probleme.
export function runRaw(src, ref) {
  return ev(parseFormula(src), ref);
}

// Calcul cu context (expresiile din formulare și rapoarte, expr.js):
// env = { now: Date (ora tipăririi), rows: înregistrările domeniului, rowRef: r => (nume => valoare) }.
export function runEnv(ast, ref, env = {}) {
  const prev = NOW_AT;
  NOW_AT = env.now || prev;
  try { return ev(ast, ref, env); } finally { NOW_AT = prev; }
}
export { formatValue };

// Rezultatul convertit la tipul ales, în forma păstrată de aplicație:
// number -> număr, text -> șir, date -> „AAAA-LL-ZZ”, bool -> true/false; gol -> null.
export function castResult(v, type) {
  if (v === undefined || v === null || (v === '' && type !== 'text')) return null;
  switch (type) {
    case 'text': { const s = toStr(v); return s === '' ? null : s; }
    case 'date': { const d = toDate(v); return d ? daysToIso(d.days) : null; }
    case 'bool': return toBool(v);
    default: { if (isDate(v)) return null; const n = toNum(v); return numOrNull(n); }
  }
}

// Tipul probabil al unei valori brute (pentru propunerea din editor).
export const guessType = v => (isDate(v) ? 'date' : typeof v === 'boolean' ? 'bool' : typeof v === 'string' && isNaN(parseNum(v)) ? 'text' : 'number');

// Formule gata făcute (propuneri). need: tipurile de câmp necesare (primul câmp găsit de acel tip ia locul lui {0}, {1}…)
export const EXAMPLES = [
  { name: 'Vârsta (ani împliniți)', f: 'AGE({0})', type: 'number', need: ['date'] },
  { name: 'Zile până la aniversare', f: 'DAYSTOANNIV({0})', type: 'number', need: ['date'] },
  { name: 'Următoarea aniversare', f: 'NEXTANNIV({0})', type: 'date', need: ['date'] },
  { name: 'Zile trecute de la dată', f: 'DAYS({0}; TODAY())', type: 'number', need: ['date'] },
  { name: 'Scadență la 30 de zile', f: 'ADDDAYS({0}; 30)', type: 'date', need: ['date'] },
  { name: 'Expiră în (luni)', f: 'MONTHS(TODAY(); ADDYEARS({0}; 1))', type: 'number', need: ['date'] },
  { name: 'Ziua săptămânii', f: 'DAYNAME({0})', type: 'text', need: ['date'] },
  { name: 'Luna și anul', f: 'FORMATDATE({0}; "LLLL AAAA")', type: 'text', need: ['date'] },
  { name: 'Weekend?', f: 'WEEKDAY({0}) >= 6', type: 'bool', need: ['date'] },
  { name: 'Valoare = cantitate × preț', f: 'ROUND({0} * {1}; 2)', type: 'number', need: ['num', 'num'] },
  { name: 'Preț cu TVA 19%', f: 'ROUND({0} * 1,19; 2)', type: 'number', need: ['num'] },
  { name: 'Procent din total', f: 'IFERROR(ROUND({0} / {1} * 100; 1); 0)', type: 'number', need: ['num', 'num'] },
  { name: 'Diferență (fără semn)', f: 'ABS({0} - {1})', type: 'number', need: ['num', 'num'] },
  { name: 'Nume complet', f: 'TRIM({0} & " " & {1})', type: 'text', need: ['text', 'text'] },
  { name: 'Inițiale', f: 'INITIALS({0})', type: 'text', need: ['text'] },
  { name: 'Majuscule la fiecare cuvânt', f: 'PROPER({0})', type: 'text', need: ['text'] },
  { name: 'Primele 3 litere (cod)', f: 'UPPER(LEFT({0}; 3))', type: 'text', need: ['text'] },
  { name: 'Suma în text', f: 'TEXT({0}; 2) & " lei"', type: 'text', need: ['num'] },
  { name: 'Mare / mică (prag 1000)', f: 'IF({0} > 1000; "mare"; "mică")', type: 'text', need: ['num'] },
  { name: 'Lipsește completarea?', f: 'ISEMPTY({0})', type: 'bool', need: ['any'] },
];
