// Calculatorul de lângă câmpurile numerice (C9): Design → câmpul → Afișare → „Calculator lângă câmp” (f.calc).
// evalCalc(text) -> { value } | { error }: analizor propriu (fără eval), cu ordinea operațiilor:
//   paranteze, apoi × ÷, apoi + −; virgula e separatorul zecimal (punctul de pe tastatură devine virgulă).
//   Procentul: „200 + 10%” = 220, „200 − 10%” = 180, „200 × 10%” = 20, „10%” singur = 0,1.
// liveCalc(text): ca evalCalc, dar o expresie începută („125 + ”, „(2 + 3”) dă rezultatul de până acum.
// roundFor(f, v): rotunjirea la zecimalele câmpului (întreg la Număr întreg, 2 la Monedă dacă nu s-a ales altfel).
// openCalc(f, start) -> Promise<{ value } | null>: panoul de jos; null = Renunță; { value: null } = câmpul golit.
import { h, icon, modal } from './ui.js';
import { fmtNum } from './format.js';

export const CALC_TYPES = ['int', 'decimal', 'currency'];
const OPS = { '+': '+', '-': '−', '−': '−', '*': '×', '×': '×', 'x': '×', '/': '÷', '÷': '÷', ':': '÷' };

function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[\d,.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[\d,.]/.test(s[j])) j++;
      const raw = s.slice(i, j).replace(/\./g, ',');
      if ((raw.match(/,/g) || []).length > 1 || raw === ',') throw new Error('Număr greșit: ' + raw);
      out.push({ k: 'n', v: Number(raw.replace(',', '.')) });
      i = j;
      continue;
    }
    if (OPS[ch]) { out.push({ k: 'op', v: OPS[ch] }); i++; continue; }
    if ('()%'.includes(ch)) { out.push({ k: ch }); i++; continue; }
    throw new Error('Semn necunoscut: ' + ch);
  }
  return out;
}

class Incomplete extends Error {}

function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (...v) => peek()?.k === 'op' && v.includes(peek().v);
  // întoarce { v, pct } – pct: operandul s-a terminat cu %, ca la „200 + 10%”
  function expr() {
    let a = term();
    while (isOp('+', '−')) {
      const op = tokens[p++].v;
      const b = term();
      const bv = b.pct ? a.v * b.v : b.v;
      a = { v: op === '+' ? a.v + bv : a.v - bv };
    }
    return a;
  }
  function term() {
    let a = unary();
    while (isOp('×', '÷')) {
      const op = tokens[p++].v;
      const b = unary();
      if (op === '÷' && b.v === 0) throw new Error('Împărțire la zero');
      a = { v: op === '×' ? a.v * b.v : a.v / b.v, pct: false };
    }
    return a;
  }
  function unary() {
    if (isOp('−')) { p++; const a = unary(); return { v: -a.v, pct: a.pct }; }
    if (isOp('+')) { p++; return unary(); }
    let a = primary();
    while (peek()?.k === '%') { p++; a = { v: a.v / 100, pct: true }; }
    return a;
  }
  function primary() {
    const t = peek();
    if (!t) throw new Incomplete('Expresie neterminată');
    if (t.k === 'n') { p++; return { v: t.v, pct: false }; }
    if (t.k === '(') {
      p++;
      const a = expr();
      if (!peek()) throw new Incomplete('Lipsește „)”');
      if (peek().k !== ')') throw new Error('Lipsește „)”');
      p++;
      return { v: a.v, pct: false };
    }
    throw new Error('Expresie greșită');
  }
  const r = expr();
  if (p < tokens.length) throw new Error(tokens[p].k === ')' ? 'Prea multe „)”' : 'Expresie greșită');
  return r.v;
}

const clean = v => (Math.abs(v) < 1e-12 ? 0 : +v.toPrecision(15));

export function evalCalc(text) {
  const s = String(text ?? '').trim();
  if (!s) return { value: null };
  try {
    const v = parse(tokenize(s));
    if (!isFinite(v)) return { error: 'Rezultat prea mare' };
    return { value: clean(v) };
  } catch (e) {
    return { error: e.message, incomplete: e instanceof Incomplete };
  }
}

// rezultatul de până acum: fără operatorii de la capăt, cu parantezele închise
export function liveCalc(text) {
  let s = String(text ?? '').trim();
  const full = evalCalc(s);
  if (!full.error || !full.incomplete) return full;
  s = s.replace(/[\s+\-−×÷*/:(]+$/, '');
  let open = 0;
  for (const ch of s) { if (ch === '(') open++; else if (ch === ')') open--; }
  if (open > 0) s += ')'.repeat(open);
  const r = evalCalc(s);
  return r.error ? full : r;
}

export function decimalsFor(f) {
  if (f.type === 'int') return 0;
  if (f.decimals !== '' && f.decimals != null) return +f.decimals;
  return f.type === 'currency' ? 2 : null;
}

export function roundFor(f, v) {
  if (v == null || !isFinite(v)) return v;
  const d = decimalsFor(f);
  if (d == null) return clean(v);
  const k = 10 ** d;
  return clean(Math.round((v + Math.sign(v) * Number.EPSILON * Math.abs(v)) * k) / k);
}

// numărul ca text de scris în calculator (fără separatorul miilor)
const plainNum = v => (v == null || v === '' ? '' : String(clean(+v)).replace('.', ','));
export const showNum = (v, dec) => fmtNum(v, dec ?? '', 10);

export function openCalc(f, start = null) {
  document.activeElement?.blur?.(); // fără tastatura telefonului peste calculator
  let expr = plainNum(start);
  const exprEl = h('div', { class: 'calc-expr', 'aria-live': 'polite' });
  const resEl = h('div', { class: 'calc-res' });
  const noteEl = h('div', { class: 'calc-note muted small' });
  const dec = decimalsFor(f);
  const range = () => {
    const r = liveCalc(expr);
    if (r.value == null) return '';
    const v = roundFor(f, r.value), mn = f.min === '' || f.min == null ? null : +f.min, mx = f.max === '' || f.max == null ? null : +f.max;
    if (mn != null && !isNaN(mn) && v < mn) return `Sub minimul câmpului (${showNum(mn)}).`;
    if (mx != null && !isNaN(mx) && v > mx) return `Peste maximul câmpului (${showNum(mx)}).`;
    return '';
  };
  const paint = () => {
    exprEl.textContent = expr || '0';
    const r = liveCalc(expr);
    resEl.classList.toggle('err', !!(r.error && !r.incomplete));
    resEl.textContent = r.error ? (r.incomplete ? '' : r.error) : r.value == null ? '' : '= ' + showNum(roundFor(f, r.value), dec);
    noteEl.textContent = range();
  };
  const last = () => expr.trimEnd().slice(-1);
  const press = k => {
    if (k === 'C') expr = '';
    else if (k === '⌫') expr = expr.trimEnd().slice(0, -1).trimEnd();
    else if (k === '=') { const r = evalCalc(expr); if (r.value != null) expr = plainNum(r.value); }
    else if (['+', '−', '×', '÷'].includes(k)) {
      // un operator după altul îl înlocuiește (minusul poate urma după × ÷ sau „(”)
      if (/[+−×÷]$/.test(last()) && !(k === '−' && /[×÷]$/.test(last()))) expr = expr.trimEnd().slice(0, -1).trimEnd();
      if (!expr && k !== '−') return paint();
      expr = (expr ? expr.trimEnd() + ' ' : '') + k + ' ';
    } else if (k === ',') {
      const tail = /[\d,]*$/.exec(expr.trimEnd())[0];
      if (tail.includes(',')) return paint();
      expr = expr.trimEnd() + (tail ? ',' : (expr && !/[\s(]$/.test(expr) ? ' ' : '') + '0,');
    } else expr += (/[+−×÷]$/.test(expr) ? ' ' : '') + k;
    paint();
  };
  const KEYS = [['C', '(', ')', '÷'], ['7', '8', '9', '×'], ['4', '5', '6', '−'], ['1', '2', '3', '+'], ['%', '0', ',', '⌫']];
  const keyBtn = k => h('button', {
    type: 'button', class: 'calc-k' + (/[+−×÷]/.test(k) ? ' op' : k === 'C' || k === '⌫' ? ' fn' : ''),
    'aria-label': { '⌫': 'Șterge ultimul', C: 'Șterge tot', '÷': 'împărțit', '×': 'ori', '−': 'minus', '+': 'plus', '%': 'procent' }[k] || k,
    onclick: () => press(k),
  }, k === '⌫' ? icon('backspace') : k);
  let value = null;
  const take = () => {
    const r = evalCalc(expr);
    if (r.error) {
      const l = liveCalc(expr);
      if (l.error || l.value == null) { resEl.classList.add('err'); resEl.textContent = r.error; return false; }
      value = roundFor(f, l.value);
      return true;
    }
    value = r.value == null ? null : roundFor(f, r.value);
    return true;
  };
  const onKey = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const map = { Enter: 'put', '=': '=', Backspace: '⌫', Delete: 'C', '*': '×', x: '×', '/': '÷', ':': '÷', '-': '−', '.': ',' };
    if (e.key === 'Escape') { e.preventDefault(); box?.closest('.modal')?.querySelector('.modal-btns .ghost')?.click(); return; }
    const k = map[e.key] ?? (/^[\d+,%()]$/.test(e.key) ? e.key : null);
    if (!k) return;
    e.preventDefault();
    if (k === 'put') putBtn()?.click(); else press(k);
  };
  let box;
  const putBtn = () => box?.closest('.modal')?.querySelector('.modal-btns .primary');
  document.addEventListener('keydown', onKey, true);
  return modal({
    title: 'Calculator · ' + f.name,
    cls: 'sheet calc-sheet',
    onClose: () => document.removeEventListener('keydown', onKey, true),
    body: () => {
      box = h('div', { class: 'calc' },
        h('div', { class: 'calc-screen' }, exprEl, resEl),
        noteEl,
        h('div', { class: 'calc-keys' }, KEYS.flat().map(keyBtn)),
        h('button', { type: 'button', class: 'btn calc-eq', onclick: () => press('=') }, '='));
      paint();
      return box;
    },
    buttons: [
      { label: 'Renunță', value: null, cls: 'ghost' },
      { label: 'Pune în câmp', cls: 'primary', check: take, value: () => ({ value }) },
    ],
  }).then(v => v || null);
}
