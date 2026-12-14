// Rapoartele pe secțiuni (etapa 3, R6): sursa, parametrii, sortarea / gruparea și motorul de paginare, ca în Access.
//
// Paginarea se face în două treceri:
//   1. așezarea: secțiunile se pun pe pagini în ordinea din Access (Antet raport o dată; Antet / Subsol pagină pe
//      fiecare pagină; Antet / Subsol grupă la schimbarea valorii; Detaliu pe înregistrare; Subsol raport la final,
//      înaintea ultimului Subsol pagină). Se măsoară textul care crește, subtabelele, subrapoartele și imaginile;
//      se aplică „pagină nouă”, „păstrează împreună”, antetul de grupă repetat („continuare”).
//   2. desenarea: fiecare pagină pe canvas (JPEG), știind deja [Pages]; imaginile intră separat, la rezoluție mare.
// Fișele vechi („o fișă pe înregistrare”) sunt rapoarte cu câte o „rulare” pe înregistrare: fiecare începe pe
// pagină nouă și are [Page] / [Pages] proprii.
import * as db from './db.js';
import { FONT, pdfImage, loadImg } from './pdf.js';
import { show, getVal, isEmpty, computeTotals, childRows, subTable, normTable, compareVals, ftype, lookupTexts } from './fields.js';
import { imageRefs, urlOf } from './media.js';
import { subCols, loadSubs } from './subtable.js';
import { loadExt, chartExtIds } from './chartfields.js';
import { effectiveItems, emptyStyle, normForm, marginsOf, zOf } from './formview.js';
import { isReport } from './sections.js';
import { aggregate } from './aggregate.js';
import { selectionRows } from './selections.js';
import { evalExpr, showValue } from './expr.js';
import { toNum, DateV } from './formula.js';
import { recordColors } from './rules.js';
import { makeLinker, resolveSubform, MAX_DEPTH } from './links.js';
import { norm, fmtDate } from './format.js';
import { labelGeom, labelSlots, SHEET } from './labels.js';
import { drawCode } from './barcode.js';
import { chartData } from './charts.js';
import { buildScene, drawCanvas } from './chartdraw.js';

// Graficul din raport (R10): scena în „pixeli CSS” (96 / inch) pe mărimea casetei, desenată la ~200 dpi.
const CSS_MM = 96 / 25.4, CHART_K = 200 / 96;
// Înregistrările graficului: domeniul secțiunii (tot raportul în Antet / Subsol raport, grupa în Antet / Subsol grupă
// și în Detaliu). Sursa proprie a graficului (selecție, lista afișată) nu contează în raport, ca în Access.
export const chartRowsOf = ctx => ctx.rows || (ctx.rec ? [ctx.rec] : []);

export const PAGES = { A4P: [210, 297, 'A4 portret'], A4L: [297, 210, 'A4 vedere (landscape)'] };
// pixeli pe milimetru: normală ≈ 127 dpi (ca până acum), înaltă ≈ 203 dpi (text mai clar, fișier mai mare)
export const QUALITY = { normal: [5, 'Normală'], high: [8, 'Înaltă (text mai clar, fișier mai mare)'] };
export const MANY_PAGES = 300;
const PT = 0.3528; // mm pe punct tipografic
const FOOT = 8;    // mm pentru subsolul automat (titlul și „Pagina x / n”)
export const MAX_MARGIN = 60; // mm

export function pageGeom(fm) {
  if (fm.page === 'labels') { // o etichetă: grila e pe lățimea ei, în interiorul marginii
    const L = labelGeom(fm), cw = L.w - 2 * L.pad, ch = L.h - 2 * L.pad;
    return { pw: L.w, ph: L.h, m: L.pad, mt: L.pad, mr: L.pad, mb: L.pad, ml: L.pad, cw, ch, colMm: cw / fm.cols, rowMm: +fm.rowH || 6, labels: L };
  }
  const [pw, ph] = PAGES[fm.page] || PAGES.A4P;
  // marginile pe laturi (mm): un număr (aceeași pe toate) sau { t, r, b, l }; pagina rămâne cu cel puțin 40 mm de lucru
  const M = marginsOf(fm, 12), c = v => Math.max(0, Math.min(MAX_MARGIN, v));
  let mt = c(M.t), mr = c(M.r), mb = c(M.b), ml = c(M.l);
  if (pw - ml - mr < 40) { const k = (pw - 40) / (ml + mr); ml *= k; mr *= k; }
  if (ph - mt - mb - FOOT < 40) { const k = (ph - 40 - FOOT) / (mt + mb); mt *= k; mb *= k; }
  const cw = pw - ml - mr, ch = ph - mt - mb - FOOT;
  return { pw, ph, m: ml, mt, mr, mb, ml, cw, ch, colMm: cw / fm.cols, rowMm: +fm.rowH || 6 };
}
export const normReport = fm => normForm({ page: 'A4P', margins: 12, rowH: 6, ...fm, kind: 'report' });
export const subName = it => it.name || it.text || it.ref?.names?.tab || 'Subformular';

// ---- Sursa raportului (R6.1)
export const SOURCE_KINDS = [['record', 'O fișă pe înregistrare'], ['table', 'Tot tabelul'], ['view', 'Lista afișată acum'], ['selection', 'O selecție salvată']];
export function sourceLabel(t, fm) {
  const s = fm.source || {};
  if (s.kind === 'selection') { const x = (t.selections || []).find(v => v.id === s.sid); return x ? `selecția „${x.name}”` : 'selecție ștearsă'; }
  return { record: 'o fișă pe înregistrare', table: 'tot tabelul', view: 'lista afișată' }[s.kind] || 'tot tabelul';
}
// Înregistrările sursei. recs = toate înregistrările tabelului; viewRows = lista afișată acum (dacă e cazul).
// Tot tabelul și selecțiile: în ordinea adăugării (ca în tabel), dacă raportul nu are sortări proprii.
const bySeq = rs => rs.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0));
export function sourceRows(t, fm, recs, viewRows = null) {
  const s = fm.source || {};
  if (s.kind === 'view' || s.kind === 'record') return viewRows || recs;
  if (s.kind === 'selection') { const x = (t.selections || []).find(v => v.id === s.sid); return x ? selectionRows(t, bySeq(recs), x) : []; }
  return bySeq(recs);
}

// ---- Parametrii la deschidere: [{ id, fid, kind: 'range' | 'value', prompt }]; valorile: { id: { from, to } | { value } }
export const paramKind = f => (['date', 'datetime', 'int', 'decimal', 'currency', 'autonumber'].includes(ftype(f)) ? 'range' : 'value');
const paramVal = (f, s) => {
  if (s == null || String(s).trim() === '') return null;
  if (['date', 'datetime'].includes(ftype(f))) return String(s);
  const n = Number(String(s).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
export function applyParams(t, fm, rows, vals = {}) {
  for (const p of fm.params || []) {
    const f = t.fields.find(x => x.id === p.fid);
    const v = vals[p.id];
    if (!f || !v) continue;
    if (p.kind === 'range') {
      const lo = paramVal(f, v.from), hi0 = paramVal(f, v.to);
      if (lo == null && hi0 == null) continue;
      const hi = hi0 != null && ftype(f) === 'datetime' && String(hi0).length <= 10 ? hi0 + 'T99' : hi0; // până la sfârșitul zilei
      rows = rows.filter(r => {
        const x = getVal(t, r, f);
        if (isEmpty(x)) return false;
        return (Array.isArray(x) ? x : [x]).some(y => (lo == null || compareVals(y, lo) >= 0) && (hi == null || compareVals(y, hi) <= 0));
      });
    } else {
      const q = norm(String(v.value ?? '')).trim();
      if (!q) continue;
      rows = rows.filter(r => { const x = getVal(t, r, f); return !isEmpty(x) && lookupTexts(f, x).some(s => norm(s).trim() === q); });
    }
  }
  return rows;
}
// Textul parametrilor (în expresii: [Prompt], ex. ="Perioada: " & [Între datele]).
export function paramTexts(t, fm, vals = {}) {
  const out = {};
  for (const p of fm.params || []) {
    const f = t.fields.find(x => x.id === p.fid), v = vals[p.id];
    if (!f || !p.prompt) continue;
    const sh = s => (s == null || s === '' ? '' : ['date', 'datetime'].includes(ftype(f)) ? fmtDate(String(s).slice(0, 10)) : String(s));
    out[p.prompt] = !v ? '' : p.kind === 'range' ? [sh(v.from), sh(v.to)].filter(Boolean).join(' – ') : String(v.value ?? '');
  }
  return out;
}

// ---- Ordinea: sortările proprii (fără antet / subsol); gruparea o face aggregate().
function sortBy(t, rows, sorts) {
  const ss = (sorts || []).map(s => ({ f: t.fields.find(x => x.id === s.fid), dir: s.dir === -1 ? -1 : 1 })).filter(s => s.f);
  if (!ss.length) return rows;
  return rows.map((r, i) => [r, i]).sort((a, b) => {
    for (const { f, dir } of ss) {
      const x = getVal(t, a[0], f), y = getVal(t, b[0], f);
      const ex = isEmpty(x), ey = isEmpty(y);
      if (ex || ey) { if (ex !== ey) return ex ? 1 : -1; continue; }
      const c = compareVals(x, y) * dir;
      if (c) return c;
    }
    return a[1] - b[1];
  }).map(x => x[0]);
}
const usableGroups = (t, fm) => (fm.groups || []).filter(g => t.fields.some(f => f.id === g.fid));

// Parcurge corpul raportului în ordinea din Access. on.band(sec, ctx, kind, level) pentru fiecare secțiune;
// on.groupStart / on.groupEnd (opționale). ctx = { t, rec, rows, group, gkey, alt }.
async function walkBody(fm, t, rows, on) {
  const S = fm.sections;
  const base = { t, rows, rec: rows[0] || null, group: '', gkey: '' };
  await on.band(S.reportHeader, base, 'rh');
  const groups = usableGroups(t, fm);
  const sorted = sortBy(t, rows, fm.sorts);
  let n = 0;
  const detail = (r, g) => on.band(S.detail, { t, rec: r, rows: g.rows, group: g.group, gkey: g.gkey, alt: n++ % 2 === 1 }, 'detail');
  if (!groups.length) {
    for (const r of sorted) await detail(r, base);
  } else {
    const tree = aggregate(t, sorted, { groups: groups.map(g => ({ fid: g.fid, by: g.by, n: g.n, dir: g.dir })) });
    const walk = async (nodes, li, path) => {
      for (const node of nodes) {
        const g = groups[li];
        const gctx = { t, rows: node.rows, rec: node.rows[0] || null, group: node.label, gkey: path + '\u0001' + node.key };
        await on.groupStart?.(g, node, gctx, li);
        if (g.header) await on.band(g.header, gctx, 'gh', li);
        if (li + 1 < groups.length) await walk(node.children, li + 1, gctx.gkey);
        else for (const r of node.rows) await detail(r, gctx);
        await on.groupEnd?.(g, node, gctx, li);
        if (g.footer) await on.band(g.footer, gctx, 'gf', li);
      }
    };
    await walk(tree.children, 0, '');
  }
  await on.band(S.reportFooter, base, 'rf');
}
const hasBand = sec => !!sec && sec.visible && (sec.items.length > 0 || sec.h != null);
const PAGE_REF = /\[\s*(page|pages|pagina|pagini)\s*\]/i;

// Subrapoartele / subformularele raportului (și ale copiilor, cel mult MAX_DEPTH niveluri), încărcate o dată:
// Map(element -> { ct, cfm (raport normalizat sau null = tabel automat), cols, linker } | { error })
async function prepSubs(fm, mt, map = new Map(), depth = 1) {
  const items = Object.values(fm.sections).flatMap(s => s?.items || []).concat(...(fm.groups || []).flatMap(g => [g.header?.items || [], g.footer?.items || []]));
  for (const it of items) {
    if (it.kind !== 'subform' || !it.ref || map.has(it)) continue;
    const r = await resolveSubform(it.ref);
    if (!r) { map.set(it, { error: 'Tabelul subraportului nu mai există' }); continue; }
    const ct = normTable(r.t);
    if (it.ref.formId && !r.fm) { map.set(it, { error: `Macheta „${it.ref.names?.form || ''}” nu mai există` }); continue; }
    const rows = (await db.listInreg(ct.id)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const linker = makeLinker(mt, ct, rows, it.links);
    if (linker.broken) { map.set(it, { error: 'Legătura subraportului nu mai e bună: un câmp legat a fost șters' }); continue; }
    if (ct.fields.some(f => f.type === 'subtable')) await loadSubs(ct);
    await loadExt(ct, chartExtIds(ct));
    let cfm = null, cols;
    if (r.fm && isReport(r.fm)) cfm = normReport(structuredClone(r.fm));
    else if (r.fm) cols = normForm(r.fm).items.filter(x => x.kind === 'field').map(x => ct.fields.find(f => f.id === x.fid)).filter(f => f && !['photo', 'signature', 'password', 'subtable'].includes(f.type));
    if (!cfm && !cols?.length) cols = subCols({ sub: {} }, ct);
    map.set(it, { ct, cfm, cols, linker });
    if (cfm && depth < MAX_DEPTH) await prepSubs(cfm, ct, map, depth + 1);
  }
  return map;
}

// ---- Motorul. runs: [[înregistrări]] – fiecare rulare de la pagină nouă, cu numerotarea ei.
// opts: { title, px (calitatea), params: { prompt: text }, rowColors (banda colorată a fișei), now,
//         trace: [] (teste: textele desenate { p, x, y (mm), text, label, kind }),
//         confirmMany(n) -> Promise<bool> (peste MANY_PAGES pagini), onProgress(i, n),
//         onLayout(n) (numărul paginilor, după așezare), onPage(i, pagina, n) (fiecare pagină gata, pe rând),
//         stop() -> true (oprește desenarea între pagini: se întorc paginile gata, cu stopped: true) }
// -> { pages: [{ bytes, w, h, images }], landscape, total, stopped } sau null (renunțat la confirmare)
export async function renderReport(t, fm0, runs, opts = {}) {
  const fm = fm0.sections && fm0.items ? fm0 : normReport(fm0);
  const px = opts.px || QUALITY.normal[0];
  const G = pageGeom(fm);
  const [PW, PH] = G.labels ? SHEET : [G.pw, G.ph];
  const W = Math.round(PW * px), H = Math.round(PH * px);
  const mm = v => v * px;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.textBaseline = 'top';
  const font = (pt, b, i) => { g.font = `${i ? 'italic ' : ''}${b ? '700 ' : ''}${Math.round(pt * PT * px)}px ${FONT}`; };
  const wrap = (text, width) => {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const tl = line + word;
        if (g.measureText(tl).width <= width || !line.trim()) line = tl;
        else { out.push(line.trimEnd()); line = word.trimStart(); }
      }
      out.push(line.trimEnd());
    }
    return out;
  };
  const now = opts.now || new Date();
  const title = opts.title || t.name;
  if (t.fields.some(f => f.type === 'subtable')) await loadSubs(t);
  await loadExt(t, chartExtIds(t)); // graficele: câmpurile din alte tabele (R11 G6)
  const subs = await prepSubs(fm, t);
  const imgCache = new Map();
  const imgOf = key => { if (!imgCache.has(key)) imgCache.set(key, (key.startsWith('data:') ? Promise.resolve(key) : urlOf(key, true)).then(loadImg)); return imgCache.get(key); };
  const detailItems = effectiveItems(fm, t);
  const itemsOf = (form, sec, tt) => (sec === form.sections.detail && form === fm ? detailItems : sec.items)
    .filter(it => !it.hidden && (it.kind !== 'field' || tt.fields.some(f => f.id === it.fid)))
    .slice().sort((a, b) => a.y - b.y || a.x - b.x);

  // ---- Valorile casetelor calculate ale unei secțiuni (două treceri: o casetă poate citi alta) și ale subrapoartelor
  const runSum = new Map();
  function calcValues(form, items, ctx, st) {
    const tt = ctx.t;
    // casetele cu nume din Antetul / Subsolul raportului se văd în toate secțiunile (ex. procentul din totalul general)
    const controls = { ...(opts.params || {}), ...(form === fm ? run?.rc : null) }, subVals = {};
    for (const it of items) {
      if (it.kind !== 'subform') continue;
      const d = subs.get(it);
      if (!d || d.error || !d.cfm) continue;
      const kids = d.linker.rowsFor(ctx.rec);
      const o = {};
      const cits = [...d.cfm.sections.reportFooter.items, ...d.cfm.sections.reportHeader.items].filter(x => x.name);
      for (let pass = 0; pass < 2; pass++) {
        for (const c of cits) {
          try {
            o[c.name] = c.kind === 'calc' ? evalExpr('=' + (c.expr || ''), { t: d.ct, rows: kids, rec: kids[0] || null, now, controls: o })
              : c.kind === 'field' && kids[0] ? getVal(d.ct, kids[0], d.ct.fields.find(f => f.id === c.fid)) : null;
          } catch { o[c.name] = null; }
        }
      }
      subVals[subName(it)] = o;
    }
    const vals = new Map();
    const ectx = { ...ctx, now, controls, subs: subVals, page: 1, pages: 1 };
    for (let pass = 0; pass < 2; pass++) {
      for (const it of items) {
        if (it.kind === 'calc') {
          let v, err = null;
          try { v = evalExpr('=' + (it.expr || ''), ectx); } catch (e) { v = null; err = e.message; }
          vals.set(it, { v, err });
          if (it.name) controls[it.name] = v;
        } else if (it.kind === 'field' && it.name && ctx.rec) {
          controls[it.name] = getVal(tt, ctx.rec, tt.fields.find(f => f.id === it.fid));
        }
      }
    }
    // totalul cumulat (Running Sum): pe grupă sau pe tot raportul; la măsurare nu se adună
    for (const it of items) {
      if (!it.runningSum || it.runningSum === 'none' || form !== fm) continue;
      if (it.kind !== 'calc' && it.kind !== 'field') continue;
      let v = it.kind === 'calc' ? vals.get(it)?.v : getVal(tt, ctx.rec, tt.fields.find(f => f.id === it.fid));
      let n = 0;
      try { n = v instanceof DateV ? 0 : toNum(v); } catch { n = 0; }
      const k = it.runningSum === 'group' ? ctx.gkey : '';
      const s0 = runSum.get(it);
      const base = s0 && s0.k === k ? s0.v : 0;
      const sum = base + (Number.isFinite(n) ? n : 0);
      if (!st.dry) runSum.set(it, { k, v: sum });
      vals.set(it, { v: sum, err: null, run: true });
    }
    return { vals, ectx };
  }

  // Valorile casetelor calculate cu nume din Antetul / Subsolul raportului, pe toate înregistrările rulării
  // (ca în Access: =SUM([Sumă]) / [Total general] într-un subsol de grupă).
  function reportControls(rows) {
    const o = {};
    const its = [...fm.sections.reportHeader.items, ...fm.sections.reportFooter.items].filter(i => i.kind === 'calc' && i.name);
    for (let pass = 0; pass < 2; pass++) {
      for (const it of its) {
        try { o[it.name] = evalExpr('=' + (it.expr || ''), { t, rows, rec: rows[0] || null, now, controls: { ...(opts.params || {}), ...o } }); } catch { o[it.name] = null; }
      }
    }
    return o;
  }

  // ---- Așezarea unei secțiuni. pl = locul (paginile sau o bandă de măsurat); geo = { bx, colPx, rowPx }.
  // Întoarce înălțimea folosită (px). Operațiile de desen: { y, h, z, draw(g, y0, P) }.
  async function layoutBand(form, sec, ctx, geo, pl, st) {
    const tt = ctx.t;
    const items = itemsOf(form, sec, tt);
    const { vals, ectx } = calcValues(form, items, ctx, st);
    const pushes = [];
    const shiftAt = yu => pushes.reduce((s, [py, d]) => (yu >= py - 1e-6 ? s + d : s), 0);
    let maxB = 0;
    const pad = mm(1);
    const growOK = it => it.canGrow !== false && sec.canGrow !== false;
    for (const it of items) {
      const f = it.kind === 'field' || it.kind === 'check' ? tt.fields.find(x => x.id === it.fid) : null;
      const x = geo.bx + it.x * geo.colPx, w = it.w * geo.colPx;
      let hh = it.h * geo.rowPx;
      const by = it.y * geo.rowPx + shiftAt(it.y);
      const vs = { ...emptyStyle(), ...it.vs }, ls = { ...emptyStyle(), ...it.ls };
      const vpt = +vs.size > 0 ? +vs.size : 10, lpt = +ls.size > 0 ? +ls.size : 8;

      if (it.kind === 'pagebreak') { if (!st.dry) await pl.breakAt(by, true); continue; }
      if (it.kind === 'chart') {
        const c = (tt.charts || []).find(x => x.id === it.chartId);
        await pl.ensure(by, hh);
        if (!c) {
          pl.add(by, hh, zOf(it), (g2, y0) => { opts.trace?.push({ p: drawPage, y: Math.round(y0 / px), x: Math.round(x / px), text: '#Eroare: graficul nu mai există', kind: 'chart' }); font(8, false, true); g.fillStyle = '#b42318'; g.fillText('#Eroare: graficul nu mai există', x + pad, y0 + pad, w - 2 * pad); });
        } else {
          const d = chartData(tt, chartRowsOf(ctx), c);
          pl.add(by, hh, zOf(it), (g2, y0, P) => {
            P.cover?.(x, y0, w, hh);
            opts.trace?.push({ p: drawPage, y: Math.round(y0 / px), x: Math.round(x / px), text: d.title, kind: 'chart', cats: d.cats.map(k => k.label), values: d.series.map(sr => sr.values.slice()) });
            const sc = buildScene(d, { w: Math.max(80, w / px * CSS_MM), h: Math.max(60, hh / px * CSS_MM), theme: 'light' });
            P.img(drawCanvas(sc, document.createElement('canvas'), CHART_K), 'contain', x, y0, w, hh);
            if (it.border) { g.strokeStyle = '#999'; g.lineWidth = 1; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, hh - 1); }
          });
        }
        maxB = Math.max(maxB, by + hh);
        continue;
      }

      // subtabelul intern (câmp Subtabel): tabel cu înregistrările copil, continuă pe paginile următoare
      if (f?.type === 'subtable') {
        const ct = subTable(f.sub.tid);
        const rows = ct && ctx.rec ? childRows(f, ctx.rec) || [] : [];
        const used = await tableBlock(pl, { x, w, y: by, label: it.showLabel !== false ? f.name : '', ct, cols: ct ? subCols(f, ct) : [], rows, vpt, lpt, ls, totals: true });
        if (used > hh) pushes.push([it.y + it.h, used - hh]);
        maxB = Math.max(maxB, by + Math.max(used, hh));
        continue;
      }
      if (it.kind === 'subform') {
        const used = await subreport(it, { x, w, y: by, hh, vpt, lpt, ls, vs }, ctx, pl, st);
        if (used !== hh) pushes.push([it.y + it.h, used - hh]);
        if (used > 0) maxB = Math.max(maxB, by + used);
        continue;
      }

      // ---- conținutul: text, imagini
      let text = '', label = null, imgs = [], err = null, pageExpr = null;
      if (it.kind === 'field' && f) {
        const v = vals.get(it);
        if (f.type === 'photo' || f.type === 'signature') imgs = (await Promise.all(imageRefs(ctx.rec?.data[f.id]).map(imgOf))).filter(Boolean);
        else if (v?.run) text = showValue(v.v, it.fmt);
        else if (f.type === 'bool') text = getVal(tt, ctx.rec, f) ? '☑ Da' : '☐ Nu';
        else if (ctx.rec) {
          const raw = getVal(tt, ctx.rec, f);
          text = isEmpty(raw) ? '' : it.fmt ? showValue(evalExpr(`=[${f.name}]`, { t: tt, rec: ctx.rec, now }), it.fmt) : show(f, raw);
        }
        if (it.showLabel !== false) label = f.name;
        if (it.hideDup && st.prev) { // ascunde valoarea repetată (ca la rândul de deasupra)
          const same = st.prev.has(it) && st.prev.get(it) === text;
          if (!st.dry) st.prev.set(it, text);
          if (same) text = '';
        }
      } else if (it.kind === 'check' && f) {
        text = (getVal(tt, ctx.rec, f) ? '☑ ' : '☐ ') + f.name;
      } else if (it.kind === 'calc') {
        const v = vals.get(it) || {};
        err = v.err;
        text = err ? '#Eroare' : showValue(v.v, it.fmt);
        if (!err && PAGE_REF.test(it.expr || '') && !v.run) pageExpr = it.expr;
        if (it.showLabel && it.text) label = it.text;
        if (it.hideDup && st.prev) {
          const same = st.prev.has(it) && st.prev.get(it) === text;
          if (!st.dry) st.prev.set(it, text);
          if (same) text = '';
        }
      } else if (it.kind === 'text') text = it.text || '';
      else if (it.kind === 'image') { const im = it.src ? await imgOf(it.src) : null; if (im) imgs = [im]; }
      else if (!['line', 'rect'].includes(it.kind)) continue;

      // poate scădea: gol = nu ocupă loc (elementele de dedesubt urcă)
      if (it.canShrink && ['field', 'calc', 'text'].includes(it.kind) && isEmpty(text) && !imgs.length) {
        pushes.push([it.y + it.h, -hh]);
        continue;
      }
      // poate crește: textul lung nu se taie
      const lineV = mm(vpt * PT * 1.3), lineL = mm(lpt * PT * 1.3);
      const left = label && it.labelPos === 'left';
      if (text && !imgs.length && !it.code && growOK(it) && ['field', 'calc', 'text', 'check'].includes(it.kind)) {
        font(vpt, vs.b, vs.i);
        const vw = (left ? w * 0.65 : w) - 2 * pad;
        let need = wrap(text, vw).length * lineV + 2 * pad;
        if (label) {
          font(lpt, ls.b || !ls.size, ls.i);
          need = left ? Math.max(need, wrap(label, w * 0.35 - 2 * pad).length * lineL + 2 * pad) : need + lineL;
        }
        if (need > hh + 0.5) { pushes.push([it.y + it.h, need - hh]); hh = need; }
      }
      await pl.ensure(by, hh);
      const drawn = { text, label, imgs };
      pl.add(by, hh, zOf(it), (g2, y0, P) => drawItem(it, f, drawn, { x, w, hh, vs, ls, vpt, lpt, pad, lineV, lineL, err, pageExpr, ectx }, y0, P));
      maxB = Math.max(maxB, by + hh);
    }
    const baseU = sec.h != null ? sec.h : items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
    let end = baseU * geo.rowPx + shiftAt(baseU);
    if (sec.canShrink) end = Math.min(end, maxB);
    end = Math.max(end, maxB, 0);
    const bg = ctx.alt && sec.altBg ? sec.altBg : sec.bg;
    if (bg && end > 0) pl.fill(end, geo, bg);
    return end;
  }

  // Imaginile paginii (fotografii, logo, grafice): se desenează pe pagină la rândul lor (adâncimea z), iar cele peste
  // care nu se mai desenează nimic merg și separat în PDF, la rezoluție mare. Una acoperită (ex. un text pus în față)
  // rămâne doar pe pagină, ca textul să se vadă peste ea. P.cover(x, y, w, h) = zona pe care o pictează elementul următor.
  function pageImages(base) {
    const imgs = [];
    const hit = (b, x, y, w, h) => x < b.x + b.w && b.x < x + w && y < b.y + b.h && b.y < y + h;
    const P = {
      ...base,
      img: (im, fit, ix, iy, iw, ih) => {
        const k = fit === 'cover' ? Math.max(iw / im.width, ih / im.height) : Math.min(iw / im.width, ih / im.height);
        const dw = im.width * k, dh = im.height * k;
        g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip();
        try { g.drawImage(im, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh); } catch { /* imagine nedesenabilă: rămâne doar în PDF */ }
        g.restore();
        imgs.push({ im, fit, at: { x: ix, y: iy, w: iw, h: ih }, box: { x: ix / px, y: iy / px, w: iw / px, h: ih / px }, covered: false });
      },
      cover: (x, y, w, h) => { for (const q of imgs) if (!q.covered && hit(q.at, x, y, w, h)) q.covered = true; },
    };
    const finish = async () => { const out = []; for (const q of imgs) if (!q.covered) out.push(await pdfImage(q.im, q.box, q.fit)); return out; };
    return { P, finish };
  }

  function drawItem(it, f, d, o, y0, P) {
    const { x, w, hh, vs, ls, vpt, lpt, pad } = o;
    P.cover?.(x, y0, w, hh);
    g.save();
    if (it.kind === 'rect') {
      if (vs.bg) { g.fillStyle = vs.bg; g.fillRect(x, y0, w, hh); }
      g.strokeStyle = vs.color || '#999'; g.lineWidth = Math.max(1, mm(0.25));
      g.strokeRect(x + 0.5, y0 + 0.5, w - 1, hh - 1);
      g.restore(); return;
    }
    g.beginPath(); g.rect(x, y0, w, hh); g.clip();
    if (it.kind === 'line') {
      g.strokeStyle = vs.color || '#888'; g.lineWidth = Math.max(1, mm(0.3));
      g.beginPath(); g.moveTo(x, y0 + hh / 2); g.lineTo(x + w, y0 + hh / 2); g.stroke();
      g.restore(); return;
    }
    if (vs.bg) { g.fillStyle = vs.bg; g.fillRect(x, y0, w, hh); }
    let vx = x + pad, vw = w - 2 * pad, vy = y0 + pad, vh = hh - 2 * pad;
    if (d.label) {
      font(lpt, ls.b || !ls.size, ls.i);
      const lh = o.lineL;
      if (ls.bg) { g.fillStyle = ls.bg; g.fillRect(x, y0, it.labelPos === 'left' ? w * 0.35 : w, it.labelPos === 'left' ? hh : lh + pad); }
      g.fillStyle = ls.color || '#555';
      g.textAlign = ls.align || 'left';
      if (it.labelPos === 'left') {
        const lx = g.textAlign === 'right' ? x + w * 0.35 - pad : g.textAlign === 'center' ? x + w * 0.175 : x + pad;
        wrap(d.label, w * 0.35 - 2 * pad).forEach((l, n) => g.fillText(l, lx, y0 + pad + n * lh));
        vx = x + w * 0.35 + pad; vw = w * 0.65 - 2 * pad;
      } else {
        const lx = g.textAlign === 'right' ? x + w - pad : g.textAlign === 'center' ? x + w / 2 : x + pad;
        g.fillText(d.label, lx, y0 + pad);
        vy += lh; vh -= lh;
      }
      g.textAlign = 'left';
    }
    let text = d.text;
    if (o.pageExpr) { try { text = showValue(evalExpr('=' + o.pageExpr, { ...o.ectx, page: P.page, pages: P.pages }), it.fmt); } catch { text = '#Eroare'; } }
    opts.trace?.push({ p: drawPage, y: Math.round(y0 / px), x: Math.round(x / px), text: d.imgs.length ? '[imagine]' : text, label: d.label, kind: it.kind });
    if (d.imgs.length) {
      // imaginile se pun separat în PDF (≈ 200 dpi), în casetele lor, una lângă alta
      const gap = mm(1), n = d.imgs.length, iw = (vw - gap * (n - 1)) / n;
      const fit = it.kind === 'image' ? (it.fit === 'cover' ? 'cover' : 'contain') : f?.images?.pdf?.fit === 'cover' ? 'cover' : 'contain';
      d.imgs.forEach((im, k) => P.img(im, fit, vx + k * (iw + gap), vy, iw, vh));
    } else if (it.code && !isEmpty(text) && (it.kind === 'field' || it.kind === 'calc')) {
      // cod de bare / QR din valoare; dacă nu se poate (prea lung, caractere nepermise, loc prea mic): textul, cu roșu
      if (!drawCode(g, it.code, text, vx, vy, vw, vh)) { font(vpt * 0.8, false, true); g.fillStyle = '#b42318'; g.fillText('#Cod: ' + text, vx, vy, vw); }
    } else if (!isEmpty(text)) {
      font(vpt, vs.b, vs.i);
      const lh = o.lineV;
      const lines = wrap(text, vw).slice(0, Math.max(1, Math.floor((vh + 0.5) / lh)));
      const total = lines.length * lh;
      const ty = vs.valign === 'middle' ? vy + (vh - total) / 2 : vs.valign === 'bottom' ? vy + vh - total : vy;
      g.fillStyle = o.err ? '#b42318' : vs.color || '#111';
      g.textAlign = vs.align || 'left';
      const tx = g.textAlign === 'right' ? vx + vw : g.textAlign === 'center' ? vx + vw / 2 : vx;
      lines.forEach((l, n) => g.fillText(l, tx, ty + n * lh));
      g.textAlign = 'left';
    }
    g.restore();
    if (it.border) { g.strokeStyle = '#999'; g.lineWidth = 1; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, hh - 1); }
  }

  // ---- Un tabel de înregistrări copil (subtabel sau subraport fără machetă de raport): antetul se repetă
  // pe pagina următoare. -> înălțimea folosită
  async function tableBlock(pl, { x, w, y, label, ct, cols, rows, vpt, lpt, ls, totals }) {
    const pad = mm(1);
    const lineH = mm(vpt * PT * 1.35);
    const rowHpx = lineH + 2 * pad;
    let yy = y;
    if (label) {
      const lh = mm(lpt * PT * 1.4);
      await pl.ensure(yy, lh);
      pl.add(yy, lh, 0, (g2, y0) => { font(lpt, true, ls.i); g.fillStyle = ls.color || '#555'; g.fillText(label, x, y0); });
      yy += lh;
    }
    const cwid = w / Math.max(1, cols.length);
    const head = (g2, y0) => {
      g.fillStyle = '#e6ecf4'; g.fillRect(x, y0, w, rowHpx);
      font(vpt * 0.9, true); g.fillStyle = '#111';
      cols.forEach((c, k) => g.fillText(c.name, x + k * cwid + pad, y0 + pad, cwid - 2 * pad));
      g.strokeStyle = '#b8c0cc'; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, rowHpx);
    };
    // un rând se mută pe pagina următoare dacă nu încape; antetul se repetă acolo
    const place = async (h0, draw, isHead = false) => {
      if ((await pl.ensure(yy, h0)) && !isHead) { pl.add(yy, rowHpx, 0, head); yy += rowHpx; }
      pl.add(yy, h0, 0, draw); yy += h0;
    };
    await place(rowHpx, head, true);
    for (const [n, r] of rows.entries()) {
      const vals = cols.map(c => show(c, getVal(ct, r, c)));
      await place(rowHpx, (g2, y0) => {
        if (n % 2) { g.fillStyle = '#f6f8fb'; g.fillRect(x, y0, w, rowHpx); }
        font(vpt * 0.9, false); g.fillStyle = '#111';
        vals.forEach((s, k) => g.fillText(s, x + k * cwid + pad, y0 + pad, cwid - 2 * pad));
        opts.trace?.push({ p: drawPage, y: Math.round(y0 / px), x: Math.round(x / px), text: vals.join(' | '), kind: 'row' });
        g.strokeStyle = '#d4dae3'; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, rowHpx);
      });
    }
    if (!rows.length) await place(rowHpx, (g2, y0) => { font(vpt * 0.9, false, true); g.fillStyle = '#777'; g.fillText('(nicio înregistrare)', x + pad, y0 + pad); });
    const tot = totals && ct ? computeTotals(ct, rows) : [];
    for (const tt of tot) {
      const s = `${tt.field.name}: ${tt.items.map(([k, v]) => `${k} ${v}`).join('  ·  ')}`;
      await place(rowHpx, (g2, y0) => { font(vpt * 0.9, true); g.fillStyle = '#111'; g.textAlign = 'right'; g.fillText(s, x + w - pad, y0 + pad); g.textAlign = 'left'; });
    }
    return yy - y;
  }

  // ---- Subraportul (R6.6): pentru înregistrarea master, raportul copil cu înregistrările legate (fără antetul /
  // subsolul de pagină ale copilului). Fiecare secțiune a copilului se așază întreagă; la trecerea pe pagina
  // următoare se repetă Antetul raportului copil (capul de tabel). -> înălțimea folosită (0 = ascuns)
  async function subreport(it, o, ctx, pl, st) {
    const d = subs.get(it);
    const pad = mm(1);
    const note = async (s, color) => {
      const lh = mm(o.vpt * PT * 1.3) + 2 * pad;
      await pl.ensure(o.y, lh);
      pl.add(o.y, lh, zOf(it), (g2, y0) => { opts.trace?.push({ p: drawPage, y: Math.round(y0 / px), x: Math.round(o.x / px), text: s, kind: 'note' }); font(o.vpt * 0.9, false, true); g.fillStyle = color; g.fillText(s, o.x + pad, y0 + pad, o.w - 2 * pad); });
      return Math.max(o.hh, lh);
    };
    if (!d) return o.hh;
    if (d.error) return note('#Eroare: ' + d.error, '#b42318');
    const kids = d.linker.rowsFor(ctx.rec);
    if (!kids.length) {
      if (it.canShrink) return 0;
      return it.noData ? note(it.noData, '#555') : o.hh;
    }
    let yy = o.y;
    if (it.showLabel && it.text) {
      const lh = mm(o.lpt * PT * 1.4);
      await pl.ensure(yy, lh);
      pl.add(yy, lh, zOf(it), (g2, y0) => { font(o.lpt, true, o.ls.i); g.fillStyle = o.ls.color || '#555'; g.fillText(it.text, o.x, y0); });
      yy += lh;
    }
    if (!d.cfm) return yy - o.y + await tableBlock(pl, { x: o.x, w: o.w, y: yy, label: '', ct: d.ct, cols: d.cols, rows: kids, vpt: o.vpt, lpt: o.lpt, ls: o.ls, totals: true });
    const cf = d.cfm;
    const geo = { bx: o.x, colPx: o.w / cf.cols, rowPx: (+cf.rowH || 6) * px };
    const cst = { dry: st.dry, prev: new Map() };
    const atom = async (sec, c) => { const a = atomPlacer(); const h0 = await layoutBand(cf, sec, c, geo, a, cst); return { h: h0, ops: a.ops }; };
    const put = (a, at) => { for (const op of a.ops) pl.add(at + op.y, op.h, op.z, op.draw); };
    let head = null;
    await walkBody(cf, d.ct, kids, {
      groupStart: () => { cst.prev = new Map(); },
      band: async (sec, c, kind) => {
        if (!hasBand(sec)) return;
        const a = await atom(sec, c);
        if (kind === 'rh') head = a;
        if (a.h <= 0) return;
        if ((await pl.ensure(yy, a.h)) && head && kind !== 'rh') { put(head, yy); yy += head.h; }
        put(a, yy); yy += a.h;
      },
    });
    return yy - o.y;
  }

  // ---- Locurile: o bandă de măsurat (fără pagini) sau paginile documentului
  function atomPlacer() {
    const ops = [];
    return {
      ops,
      ensure: async () => false,
      breakAt: async () => {},
      add: (y, h0, z, draw) => ops.push({ y, h: h0, z, draw }),
      fill: (end, geo, color) => ops.push({ y: 0, h: end, z: -1, draw: (g2, y0) => { g.fillStyle = color; g.fillRect(geo.bx, y0, W - mm(G.mr) - geo.bx, end); } }),
    };
  }
  const pages = [];
  let cur = null, y = 0, run = null, pendingNew = false, drawPage = 0;
  const openHeads = [];
  const S = fm.sections;
  const phOn = hasBand(S.pageHeader), pfOn = hasBand(S.pageFooter);
  const geoM = { bx: mm(G.ml), colPx: mm(G.colMm), rowPx: mm(G.rowMm) };
  let pfH = mm(FOOT);
  const st = { dry: false, prev: new Map() };

  function flowPlacer() {
    const breaks = [{ bc: 0, page: cur, y }];
    const added = []; // { bc, page, op }: ce s-a pus deja (la ruperea paginii, rândul rupt se mută întreg)
    const pos = bc => { let b = breaks[0]; for (const x of breaks) if (x.bc <= bc + 1e-6) b = x; return { page: b.page, y: b.y + bc - b.bc }; };
    const pl = {
      pos,
      async breakAt(bc, force = false) {
        const p = pos(bc);
        if (force && p.y <= p.page.top + 0.5) return;
        if (bc < breaks[breaks.length - 1].bc) return;
        const i = pages.indexOf(p.page);
        let np = pages[i + 1];
        if (!np) { await newPage(); np = cur; }
        breaks.push({ bc, page: np, y: np.top });
        // elementele de pe același rând puse deja pe pagina veche trec și ele pe pagina nouă
        for (const a of added) {
          if (a.bc < bc - 1e-6 || a.page === np) continue;
          const k = a.page.ops.indexOf(a.op);
          if (k >= 0) a.page.ops.splice(k, 1);
          const q = pos(a.bc);
          a.op.y = q.y; a.page = q.page;
          q.page.ops.push(a.op);
        }
      },
      async ensure(bc, h0) {
        const p = pos(bc);
        if (p.y + h0 <= p.page.bottom + 0.5) return false;
        if (p.y <= p.page.top + 0.5) return false;          // deja sus pe pagină
        if (h0 > p.page.bottom - p.page.top) return false;  // mai înalt decât o pagină: rămâne (se taie)
        if (bc < breaks[breaks.length - 1].bc) return false;
        await pl.breakAt(bc);
        return true;
      },
      add(bc, h0, z, draw) { const p = pos(bc), op = { y: p.y, h: h0, z, draw }; p.page.ops.push(op); added.push({ bc, page: p.page, op }); },
      fill(end, geo, color) {
        const segs = breaks.filter(b => b.bc < end);
        segs.forEach((b, k) => {
          const to = k + 1 < segs.length ? segs[k + 1].bc : end;
          const hh = Math.min(to - b.bc, b.page.bottom - b.y);
          if (hh > 0) b.page.ops.push({ y: b.y, h: hh, z: -1, draw: (g2, y0) => { g.fillStyle = color; g.fillRect(geo.bx, y0, W - mm(G.mr) - geo.bx, hh); } });
        });
      },
    };
    return pl;
  }
  const measure = async (form, sec, ctx) => (hasBand(sec) ? layoutBand(form, sec, ctx, geoM, atomPlacer(), { dry: true, prev: st.prev }) : 0);
  const runCtx = () => ({ t, rows: run.rows, rec: run.rows[0] || null, group: '', gkey: '' });

  async function newPage() {
    const p = { ops: [], run, noHF: false, noPF: false };
    if (run.first === pages.length && run.rhOn && ['notRH', 'notBoth'].includes(fm.pageHF)) p.noHF = true;
    pages.push(p);
    cur = p;
    p.top = mm(G.mt);
    p.bottom = H - mm(G.mb) - (pfOn && p.noHF ? 0 : pfH);
    // ca în Access: pe prima pagină, Antetul paginii vine sub Antetul raportului (se așază după el, în place)
    if (phOn && !p.noHF && run.first === pages.length - 1 && run.rhOn) p.deferPH = true;
    else if (phOn && !p.noHF) {
      const a = atomPlacer();
      const h0 = await layoutBand(fm, S.pageHeader, runCtx(), geoM, a, st);
      for (const op of a.ops) p.ops.push({ ...op, y: p.top + op.y });
      p.top += h0;
    }
    // antetele de grupă cu „Se repetă”: din nou sus, cu „(continuare)”
    for (const oh of openHeads) {
      const a = atomPlacer();
      const h0 = await layoutBand(fm, oh.sec, oh.ctx, geoM, a, { dry: true, prev: new Map() });
      const top = p.top;
      for (const op of a.ops) p.ops.push({ ...op, y: top + op.y });
      p.ops.push({ y: top, h: h0, z: 1, draw: (g2, y0) => { opts.trace?.push({ p: drawPage, y: Math.round(y0 / px), text: '(continuare)', kind: 'cont' }); font(7.5, false, true); g.fillStyle = '#777'; g.textAlign = 'right'; g.fillText('(continuare)', W - mm(G.mr) - mm(1), y0 + mm(0.5)); g.textAlign = 'left'; } });
      p.top += h0;
    }
    y = p.top;
  }

  async function place(sec, ctx, kind, li) {
    if (!hasBand(sec)) return;
    const atTop = () => y <= cur.top + 0.5;
    if ((pendingNew || ['before', 'both'].includes(sec.forceNew)) && !atTop()) await newPage();
    pendingNew = false;
    if (sec.keepTogether && !atTop()) {
      const hh = await measure(fm, sec, ctx);
      if (y + hh > cur.bottom + 0.5 && hh <= cur.bottom - cur.top) await newPage();
    }
    if (kind === 'rf' && ['notRF', 'notBoth'].includes(fm.pageHF)) cur.noPF = true;
    const pl = flowPlacer();
    const end = await layoutBand(fm, sec, ctx, geoM, pl, st);
    const p = pl.pos(end);
    cur = p.page; y = p.y;
    if (kind === 'rf' && ['notRF', 'notBoth'].includes(fm.pageHF)) cur.noPF = true;
    if (kind === 'rh' && cur.deferPH) {
      cur.deferPH = false;
      const a = atomPlacer();
      const h0 = await layoutBand(fm, S.pageHeader, runCtx(), geoM, a, st);
      for (const op of a.ops) cur.ops.push({ ...op, y: y + op.y });
      y += h0;
    }
    if (kind === 'gh' && sec.repeat) openHeads.push({ sec, ctx, li });
    if (['after', 'both'].includes(sec.forceNew)) pendingNew = true;
  }

  // înălțimea unei grupe întregi (pentru „ține grupa împreună”) sau a antetului cu primul Detaliu
  async function groupHeight(node, li, groups, first) {
    const gg = groups[li];
    const gctx = { t, rows: node.rows, rec: node.rows[0] || null, group: node.label, gkey: '' };
    let hh = gg.header ? await measure(fm, gg.header, gctx) : 0;
    if (li + 1 < groups.length) {
      for (const ch of first ? node.children.slice(0, 1) : node.children) hh += await groupHeight(ch, li + 1, groups, first);
    } else {
      for (const r of first ? node.rows.slice(0, 1) : node.rows) hh += await measure(fm, S.detail, { ...gctx, rec: r });
    }
    if (!first && gg.footer) hh += await measure(fm, gg.footer, gctx);
    return hh;
  }

  if (G.labels) return labelPages();

  // ---- Etichetele (R8.3): Detaliul în fiecare etichetă de pe coală, în ordinea sortărilor raportului
  async function labelPages() {
    const L = G.labels;
    const rows = sortBy(t, runs.flat(), fm.sorts);
    const sheets = labelSlots(L, rows, { startAt: opts.startAt, copies: opts.copies ?? L.copies });
    if (sheets.length > MANY_PAGES && opts.confirmMany && !(await opts.confirmMany(sheets.length))) return null;
    opts.onLayout?.(sheets.length);
    run = { rows, first: 0, count: sheets.length, rc: reportControls(rows) };
    let stopped = false;
    const lw = mm(L.w), lh = mm(L.h), lp = mm(L.pad);
    const out = [];
    for (const [i, slots] of sheets.entries()) {
      if (opts.stop?.()) { stopped = true; break; }
      drawPage = i + 1;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const { P, finish } = pageImages({ page: i + 1, pages: sheets.length });
      for (const [k, rec] of slots.entries()) {
        const pos = L.pos(k), x0 = mm(pos.x), y0 = mm(pos.y);
        if (opts.outline) { g.save(); g.setLineDash([mm(1), mm(1)]); g.strokeStyle = '#9aa3b0'; g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, lw - 1, lh - 1); g.restore(); }
        if (!rec) continue;
        const ops = [];
        const pl = {
          ensure: async () => false, breakAt: async () => {},
          add: (y, h0, z, draw) => ops.push({ y, h: h0, z, draw }),
          fill: (end, geo, color) => ops.push({ y: 0, h: end, z: -1, draw: (g2, yy) => { g.fillStyle = color; g.fillRect(x0, yy - lp, lw, Math.min(lh, end + 2 * lp)); } }),
        };
        await layoutBand(fm, S.detail, { t, rec, rows, group: '', gkey: '' }, { bx: x0 + lp, colPx: (lw - 2 * lp) / fm.cols, rowPx: mm(G.rowMm) }, pl, { dry: false, prev: new Map() });
        g.save(); g.beginPath(); g.rect(x0, y0, lw, lh); g.clip(); // ce nu încape în etichetă se taie
        for (const op of ops.sort((a, b) => (a.z || 0) - (b.z || 0))) op.draw(g, y0 + lp + op.y, P);
        g.restore();
      }
      const jpg = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.92));
      const images = await finish();
      out.push({ bytes: new Uint8Array(await jpg.arrayBuffer()), w: W, h: H, images });
      opts.onPage?.(i, out[i], sheets.length);
      opts.onProgress?.(i + 1, sheets.length);
    }
    return { pages: out, landscape: false, sheets: sheets.length, total: sheets.length, stopped };
  }

  if (pfOn) pfH = await measure(fm, S.pageFooter, { t, rows: runs[0] || [], rec: runs[0]?.[0] || null });
  const rf = (opts.rowColors && t.fields.find(f => f.rulesRow && f.rules?.length)) || null;
  for (const rows of runs) {
    run = { rows, first: pages.length, rhOn: hasBand(S.reportHeader), color: rf && rows[0] ? recordColors(t, rows[0], rf) : null, rc: reportControls(rows) };
    openHeads.length = 0;
    pendingNew = false;
    runSum.clear();
    st.prev = new Map();
    await newPage();
    const groups = usableGroups(t, fm);
    await walkBody(fm, t, rows, {
      band: (sec, ctx, kind, li) => place(sec, ctx, kind, li),
      groupStart: async (gg, node, gctx, li) => {
        st.prev = new Map();
        if (gg.keepTogether !== 'none' && y > cur.top + 0.5) {
          const hh = await groupHeight(node, li, groups, gg.keepTogether === 'first');
          if (y + hh > cur.bottom + 0.5 && hh <= cur.bottom - cur.top) await newPage();
        }
      },
      groupEnd: (gg, node, gctx, li) => { for (let i = openHeads.length - 1; i >= 0; i--) if (openHeads[i].li >= li) openHeads.splice(i, 1); },
    });
    run.count = pages.length - run.first;
  }

  // ---- a doua trecere: desenarea
  if (pages.length > MANY_PAGES && opts.confirmMany && !(await opts.confirmMany(pages.length))) return null;
  opts.onLayout?.(pages.length);
  const out = [];
  let stopped = false;
  for (const [i, p] of pages.entries()) {
    if (opts.stop?.()) { stopped = true; break; }
    drawPage = i + 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    if (p.run.color) { g.fillStyle = p.run.color.bg; g.fillRect(0, 0, W, mm(3)); } // culoarea înregistrării: bandă sus
    const { P, finish } = pageImages({ page: i - p.run.first + 1, pages: p.run.count });
    for (const op of p.ops.slice().sort((a, b) => (a.z || 0) - (b.z || 0))) op.draw(g, op.y, P);
    if (pfOn) {
      if (!p.noHF && !p.noPF) {
        const a = atomPlacer();
        run = p.run;
        await layoutBand(fm, S.pageFooter, runCtx(), geoM, a, { dry: true, prev: new Map() });
        const top = H - mm(G.mb) - pfH;
        for (const op of a.ops.sort((u, v) => (u.z || 0) - (v.z || 0))) op.draw(g, top + op.y, P);
      }
    } else {
      // subsolul automat: titlul și numărul paginii
      font(7.5, false);
      g.fillStyle = '#777';
      g.fillText(title, mm(G.ml), H - mm(G.mb) - mm(3));
      if (P.pages > 1) { g.textAlign = 'right'; g.fillText(`Pagina ${P.page} / ${P.pages}`, W - mm(G.mr), H - mm(G.mb) - mm(3)); g.textAlign = 'left'; }
    }
    const jpg = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.9));
    const images = await finish();
    out.push({ bytes: new Uint8Array(await jpg.arrayBuffer()), w: W, h: H, images });
    opts.onPage?.(i, out[i], pages.length);
    opts.onProgress?.(i + 1, pages.length);
  }
  return { pages: out, landscape: fm.page === 'A4L', total: pages.length, stopped };
}

// Raportul pentru înregistrările date: „o fișă pe înregistrare” = o rulare pe înregistrare; altfel una singură.
export function runsFor(fm, rows) {
  return fm.source?.kind === 'record' ? rows.map(r => [r]) : [rows];
}
