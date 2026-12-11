// Utilitare de formatare (format românesc) și funcții mici comune.

const pad = n => String(n).padStart(2, '0');

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

// Normalizare pentru căutare: litere mici, fără diacritice.
export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Formatoarele se păstrează (unul pentru fiecare număr de zecimale): toLocaleString cu opțiuni
// creează unul nou la fiecare apel și e de ~30 de ori mai lent (căutare, listă, exporturi pe mii de rânduri).
const NF = new Map();
export function fmtNum(v, dec, maxDefault = 10) {
  if (v == null || v === '' || isNaN(v)) return '';
  const key = dec == null || dec === '' ? 'm' + maxDefault : 'd' + dec;
  let nf = NF.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat('ro-RO', dec == null || dec === ''
      ? { maximumFractionDigits: maxDefault }
      : { minimumFractionDigits: +dec, maximumFractionDigits: +dec });
    NF.set(key, nf);
  }
  return nf.format(Number(v));
}

export function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = String(s).split('-');
  return d ? `${d}.${m}.${y}` : String(s);
}

export function fmtDateTime(s) {
  if (!s) return '';
  const [d, t] = String(s).split('T');
  return fmtDate(d) + (t ? ' ' + t.slice(0, 8) : '');
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function nowTime() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Acceptă „1234,56”, „1.234,56”, „1234.56”, „1,234.56”. Întoarce null dacă e gol, NaN dacă e invalid.
export function parseNum(s) {
  s = String(s ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) {
    s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lc >= 0) {
    s = s.replace(',', '.');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return Number(s);
}

export { pad };

export const safeFileName = s => String(s || 'colectie').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'colectie';

export function uniqueName(name, existing) {
  const set = new Set(existing.map(norm));
  if (!set.has(norm(name))) return name;
  for (let i = 2; ; i++) {
    const n = `${name} (${i})`;
    if (!set.has(norm(n))) return n;
  }
}
