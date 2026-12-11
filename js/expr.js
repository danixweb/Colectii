// Expresiile controalelor calculate din formulare și rapoarte (ca în Access: „=expresie”).
// Limbajul e cel al câmpurilor calculate (formula.js), plus contextul:
//   [Câmp]                     câmpul înregistrării curente (în antete: prima înregistrare a domeniului)
//   [Page], [Pages]            pagina curentă și numărul de pagini (și [Pagina], [Pagini])
//   [Grupa]                    în raport: valoarea grupei curente, ca în listă (ex. „mar. 2026”, „T1 2026”)
//   [CurrentRecord], [RecordCount]  în formular: a câta înregistrare din lista din care s-a deschis și câte are lista
//   [Control]                  valoarea altui control din aceeași machetă
//   [Subformular].[Control]    o casetă din subsolul unui subformular / subraport (ex. =[Linii].[Total])
//   SUM / COUNT / AVG / MIN / MAX([Câmp]) și COUNT(*)  pe domeniul secțiunii (grupă, raport, formular)
//   DATE(), TIME(), NOW()      data și ora tipăririi (aceleași pe toate paginile)
// Totalul cumulat (Running Sum) e o proprietate a controlului: runningSums().
import { parseFormula, runEnv, formulaRefs, toStr, toNum, formatValue, DateV } from './formula.js';
import { hasField, exprFieldRef } from './fields.js';
import { norm, fmtNum } from './format.js';

export const isExpr = s => typeof s === 'string' && /^\s*=/.test(s);
const body = src => String(src ?? '').replace(/^\s*=/, '');
export const parseExpr = src => parseFormula(body(src));

const VARS = { page: 'page', pagina: 'page', pages: 'pages', pagini: 'pages', currentrecord: 'current', recordcount: 'count', grupa: 'group', group: 'group' };
const findKey = (o, name) => {
  if (!o) return null;
  const n = norm(name).trim();
  for (const k of Object.keys(o)) if (norm(k).trim() === n) return { v: o[k] };
  return null;
};

// ctx = { t, rec, rows, page, pages, current, count, now, controls: { nume: valoare }, subs: { Subformular: { Control: valoare } } }
function refFor(ctx, rec) {
  return (name, parts) => {
    if (parts) { const sf = findKey(ctx.subs, parts[0]); if (sf) { const c = findKey(sf.v, parts[1]); if (c) return c.v ?? null; } }
    if (ctx.t && hasField(ctx.t, name)) return rec ? exprFieldRef(ctx.t, rec, name) : null;
    const c = findKey(ctx.controls, name);
    if (c) return c.v ?? null;
    const k = VARS[norm(name).trim()];
    if (k) return ctx[k] ?? null;
    throw new Error(`Necunoscut: [${name}]`);
  };
}

// Valoarea brută a expresiei. Aruncă eroarea (pentru editor).
export function evalExpr(src, ctx = {}) {
  const ast = parseExpr(src);
  const rec = ctx.rec || ctx.rows?.[0] || null;
  return runEnv(ast, refFor(ctx, rec), {
    now: ctx.now,
    rows: Array.isArray(ctx.rows) ? ctx.rows : null,
    rowRef: r => refFor(ctx, r),
  });
}

// Valoarea ca text, pentru afișare / tipărire; fmt = modelul FORMAT al controlului (opțional).
export function showValue(v, fmt) {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.map(x => showValue(x, fmt)).join(', ');
  if (fmt) return formatValue(v, fmt);
  if (typeof v === 'number') return Number.isFinite(v) ? fmtNum(Math.round(v * 1e10) / 1e10) : '';
  return toStr(v);
}

// Textul unui control calculat; la eroare: „#Eroare” (ca în Access) și mesajul.
export function exprText(src, ctx = {}, fmt = '') {
  try { return { text: showValue(evalExpr(src, ctx), fmt), error: null }; }
  catch (e) { return { text: '#Eroare', error: e.message }; }
}

// Verificare în editor: sintaxa și numele. opts = { controls: [nume], subs: { Subformular: [controale] } }.
// Întoarce null sau { message, pos }.
export function checkExpr(t, src, opts = {}) {
  const s = String(src ?? '');
  const off = s.length - body(s).length;
  try {
    const ast = parseExpr(s);
    for (const n of formulaRefs(ast)) {
      if (t && hasField(t, n)) continue;
      if (VARS[norm(n).trim()]) continue;
      if ((opts.controls || []).some(c => norm(c).trim() === norm(n).trim())) continue;
      const dot = n.indexOf('.');
      if (dot > 0 && opts.subs) {
        const sf = findKey(opts.subs, n.slice(0, dot));
        if (sf && (sf.v || []).some(c => norm(c).trim() === norm(n.slice(dot + 1)).trim())) continue;
      }
      const at = s.indexOf('[' + (dot > 0 ? n.slice(0, dot) : n));
      return { message: `Necunoscut: [${n.replace('.', '].[')}]`, pos: at };
    }
    return null;
  } catch (e) { return { message: e.message, pos: e.pos == null ? null : e.pos + off }; }
}

// Totaluri cumulate: mode 'none' | 'group' (se reia la fiecare grupă nouă) | 'all' (pe tot raportul).
export function runningSums() {
  const m = new Map();
  return (id, v, mode, groupKey = '') => {
    if (!mode || mode === 'none') return v;
    const k = mode === 'group' ? groupKey : '';
    let s = m.get(id);
    if (!s || s.k !== k) s = { k, v: 0 };
    let n = 0;
    try { n = v instanceof DateV ? 0 : toNum(v); } catch { n = 0; }
    s.v += Number.isFinite(n) ? n : 0;
    m.set(id, s);
    return s.v;
  };
}

// Categoria „Raport / formular” din editorul de formule.
export const EXPR_HELP = [
  { sig: '[Page]', desc: 'Numărul paginii curente', ex: '="Pagina " & [Page]', ins: '[Page]' },
  { sig: '[Pages]', desc: 'Numărul total de pagini', ex: '="Pagina " & [Page] & " din " & [Pages]', ins: '[Pages]' },
  { sig: '[Grupa]', desc: 'În raport: numele grupei curente (ex. luna, categoria)', ex: '=[Grupa] & ": " & COUNT(*) & " înregistrări"', ins: '[Grupa]' },
  { sig: '[CurrentRecord] / [RecordCount]', desc: 'În formular: a câta înregistrare din listă și câte are lista', ex: '="Înregistrarea " & [CurrentRecord] & " din " & [RecordCount]', ins: '[CurrentRecord]' },
  { sig: 'DATE()', desc: 'Data tipăririi (aceeași pe toate paginile)', ex: '="Tipărit la " & FORMAT(DATE(); "dd.mm.yyyy")', ins: 'DATE()' },
  { sig: 'TIME()', desc: 'Ora tipăririi', ex: '=FORMAT(NOW(); "dd.mm.yyyy hh:nn")', ins: 'TIME()' },
  { sig: 'SUM([Câmp])', desc: 'În subsol sau în antetul grupei: suma pe toate înregistrările grupei / raportului', ex: '=SUM([Sumă])', ins: 'SUM([])', back: 2 },
  { sig: 'COUNT(*)', desc: 'Câte înregistrări are grupa / raportul', ex: '=COUNT(*) & " înregistrări"', ins: 'COUNT(*)' },
  { sig: 'AVG / MIN / MAX([Câmp])', desc: 'Media, cea mai mică, cea mai mare valoare din grupă / raport', ex: '=AVG([Nota])', ins: 'AVG([])', back: 2 },
  { sig: '[Control]', desc: 'Valoarea altei casete din aceeași machetă', ex: '=[Total] * 0,19', ins: '[]', back: 1 },
  { sig: '[Subformular].[Control]', desc: 'O casetă din subsolul unui subformular / subraport', ex: '=[Linii].[Total]', ins: '[].[]', back: 4 },
  { sig: 'FORMAT(valoare; "model")', desc: 'Număr sau dată ca text: "0,00", "#.##0,00 lei", "0%", "dd.mm.yyyy", "d mmmm yyyy"', ex: '=FORMAT(SUM([Sumă]); "lei")', ins: 'FORMAT(; "0,00")', back: 9 },
];
