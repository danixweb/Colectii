// Editorul machetelor pe secțiuni (formulare și rapoarte, ca în Access; etapa 3, R4).
// Benzile secțiunilor (bara cu numele, ⋮ cu proprietățile, mânerul de înălțime), elementele pe grila fiecărei
// secțiuni (y relativ la secțiune), mutarea între secțiuni (tragere peste altă secțiune / bara ei, sau „Secțiunea”),
// controalele ca în Access, foaia de proprietăți Format / Date / Altele, „Structură”, selecție multiplă, aliniere,
// Copiază / Lipește, Anulează / Refă.
import * as db from './db.js';
import { h, icon, toast, confirmBox, sheet, modal, fieldRow, switchEl, helpTitle } from './ui.js';
import { goBack } from './nav.js';
import { loadTable, cache } from './state.js';
import { TYPES, show, getVal, normTable } from './fields.js';
import { uid } from './format.js';
import { notFound } from './design.js';
import { LAYOUTS, newItem, normForm, generate, effectiveItems, bottom, styleCell, emptyStyle, REF_W, fieldH, marginsOf, stackOrder } from './formview.js';
import { PAGES, pageGeom, normPrint, printH } from './sheetpdf.js';
import { SOURCE_KINDS, paramKind, MAX_MARGIN } from './report.js';
import { loadSubs } from './subtable.js';
import { loadExt, chartExtIds } from './chartfields.js';
import { migrateForm, isReport, sectionList, PAGE_HF } from './sections.js';
import { checkExpr, exprText, evalExpr } from './expr.js';
import { groupSortPanel } from './groupsort.js';
import { formulaEditor } from './formulaeditor.js';
import { allTables, tableLabel } from './tableref.js';
import { suggestLinks, checkLinks, linkKind, MAX_PAIRS, nestProblem, formGetter, resolveSubform, fillSubformNames } from './links.js';

const STEPS = [8, 12, 16, 20, 24, 32, 40];
const SIZES = ['', '10', '12', '14', '16', '18', '20', '24', '28', '32'];
const PT_SIZES = ['', '7', '8', '9', '10', '11', '12', '14', '16', '18', '20', '24', '28'];
const ROW_MM = [3, 4, 5, 6, 8, 10];
export const KIND_NAMES = {
  field: 'Casetă de text', text: 'Etichetă', calc: 'Casetă calculată', check: 'Casetă de bifare', image: 'Imagine fixă',
  rect: 'Dreptunghi', line: 'Linie', pagebreak: 'Salt de pagină', subform: 'Subformular', chart: 'Grafic',
};
const FMT_PRESETS = ['0', '0,00', '#.##0,00', '#.##0,00 lei', 'lei', '0%', '0,0%', 'dd.mm.yyyy', 'd mmmm yyyy', 'dddd, d mmmm yyyy', 'mmmm yyyy', 'hh:nn', 'Da/Nu'];
const NUMERIC = ['int', 'decimal', 'currency', 'autonumber'];

// Imaginea fixă (logo): micșorată (max 600 px) și păstrată în machetă, ca să ajungă și în fișierele de structură
// (acestea nu conțin imaginile din „fisiere”).
export async function logoData(file, max = 600) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let url = c.toDataURL('image/png');
    if (url.length > 200000) url = c.toDataURL('image/jpeg', 0.85);
    return { src: url, iw: c.width, ih: c.height };
  } finally { URL.revokeObjectURL(src); }
}

export async function screenFormEdit(ctx, el, tid, formId) {
  const t = await loadTable(tid);
  if (!t) return notFound(ctx, el);
  const orig = (t.forms || []).find(x => x.id === formId);
  if (!orig) return notFound(ctx, el);
  const isPrint = isReport(orig);
  const fm = isPrint ? normPrint(structuredClone(orig)) : normForm(structuredClone(orig));
  await loadSubs(t, cache); // previzualizarea: subtabelele
  await loadExt(t, chartExtIds(t)); // graficele: câmpurile din alte tabele (R11 G6)
  fm.items = effectiveItems(fm, t); // câmpurile adăugate între timp apar la finalul Detaliului
  fm.sections.detail.items = fm.items;
  const start = JSON.stringify(fm);
  let done = false;
  let sel = [];            // id-urile elementelor alese (în ordinea alegerii)
  let multi = false;       // „Selectează mai multe”: atingerea adaugă / scoate din selecție
  let curSec = 'detail';   // secțiunea în care se adaugă / lipesc elementele
  let propTab = 'format';
  let clip = null;         // elementele copiate
  let zoom = 1;
  const collapsed = new Set();
  const subNames = {};     // numele subformularelor -> numele controalelor lor (pentru verificarea expresiilor)
  const undo = [], redo = [];
  const SNAP_KEYS = ['sections', 'cols', 'rowH', 'snap', 'margins', ...(isPrint ? ['page', 'labels', 'groups', 'sorts', 'source', 'pageHF', 'params'] : ['view'])];
  const snap0 = () => JSON.stringify(Object.fromEntries(SNAP_KEYS.map(k => [k, fm[k]])));
  let last = snap0();
  const changed = () => { const s = snap0(); if (s !== last) { undo.push(last); redo.length = 0; last = s; } draw(); };
  const restore = s => {
    Object.assign(fm, JSON.parse(s)); last = s;
    fm.items = fm.sections.detail.items;
    sel = sel.filter(id => locate(id));
    draw();
  };

  ctx.setTitle((isPrint ? 'Raport · ' : 'Formular · ') + fm.name);
  ctx.back = `#/t/${tid}/design`;
  ctx.canLeave = async () => done || JSON.stringify(fm) === start
    || confirmBox('Ai modificări nesalvate la formular. Ieși fără să le salvezi?', 'Ieși fără salvare', true);
  ctx.setActions([
    { icon: 'undo', label: 'Anulează', run: () => { if (undo.length) { redo.push(last); restore(undo.pop()); } } },
    { icon: 'redo', label: 'Refă', run: () => { if (redo.length) { undo.push(last); restore(redo.pop()); } } },
    { icon: 'check', label: 'Salvează', run: save },
  ]);

  const sample = cache.records.reduce((m, r) => (!m || (r.seq || 0) > (m.seq || 0) ? r : m), null);
  const fieldOf = id => t.fields.find(f => f.id === id);
  const step = () => (fm.snap ? 1 : 0.25);
  const snapV = v => Math.round(v / step()) * step();
  const isLabels = () => isPrint && fm.page === 'labels';
  const secs = () => (isLabels() ? sectionList(fm).filter(x => x.key === 'detail') : sectionList(fm)); // eticheta: doar Detaliul
  const secOf = key => secs().find(x => x.key === key) || null;
  const locate = id => { for (const x of secs()) { const it = x.s.items.find(i => i.id === id); if (it) return { it, x }; } return null; };
  const allItems = () => secs().flatMap(x => x.s.items);
  const secName = x => x.name + (x.level != null && fm.groups?.[x.level] ? `: ${fieldOf(fm.groups[x.level].fid)?.name || '?'}` : '');

  const tools = h('div', { class: 'fe-tools' });
  const wrap = h('div', { class: 'fe-wrap' });
  const props = h('div', { class: 'fe-props' });

  // ---- Derularea cu două degete. Elementele machetei preiau atingerea (ca să poată fi trase), așa că pe ele un deget
  // nu derulează. Cu două degete, oriunde pe machetă, se derulează zona; la capătul ei, derularea continuă cu pagina.
  // Dacă primul deget începuse să tragă un element, mutarea se anulează (elementul revine).
  const touches = new Map(); // pointerId -> { x, y }
  let pan = null;            // { x, y } – mijlocul celor două degete
  const mid = () => { const a = [...touches.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; };
  wrap.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) pan = mid();
  }, true);
  const onMove = e => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pan || touches.size < 2) return;
    const m = mid(), dx = m.x - pan.x, dy = m.y - pan.y;
    pan = m;
    wrap.scrollLeft -= dx;
    const before = wrap.scrollTop;
    wrap.scrollTop -= dy;
    const rest = -dy - (wrap.scrollTop - before); // cât n-a mai încăput în zonă: trece la pagină
    if (Math.abs(rest) >= 1) window.scrollBy(0, rest);
  };
  const lift = e => {
    if (!touches.delete(e.pointerId)) return;
    if (!touches.size) pan = null;      // tragerea anulată rămâne anulată până se ridică toate degetele
  };
  document.addEventListener('pointermove', onMove, true);
  document.addEventListener('pointerup', lift, true);
  document.addEventListener('pointercancel', lift, true);
  ctx.destroy = () => {
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('pointerup', lift, true);
    document.removeEventListener('pointercancel', lift, true);
  };
  const panning = () => !!pan;
  el.append(tools, wrap, props, h('div', { class: 'savebar' },
    h('button', { type: 'button', class: 'btn primary block', onclick: save }, icon('check'), isPrint ? 'Salvează raportul' : 'Salvează formularul')));

  function tbtn(ic, label, run, on = false) {
    // doar iconița; numele apare la trecerea mouse-ului (title) și e citit de cititorul de ecran (aria-label)
    return h('button', { type: 'button', class: 'btn ghost sm fe-tb' + (on ? ' on' : ''), 'aria-label': label, 'aria-pressed': on ? 'true' : null, title: label, onclick: run }, icon(ic));
  }
  function drawTools() {
    tools.replaceChildren(...[
      tbtn('plus', 'Adaugă', addItem),
      tbtn('layers', 'Structură', structure),
      tbtn('multi', 'Selectează mai multe', () => { multi = !multi; if (!multi && sel.length > 1) sel = sel.slice(-1); draw(); }, multi),
      clip ? tbtn('paste', 'Lipește', paste) : null,
      isPrint ? tbtn('report', 'Raport', reportDialog) : null,
      isPrint && !isLabels() ? tbtn('sort', 'Sortare și grupare', groupSort) : null,
      isLabels() ? tbtn('tag', 'Etichete', labelsSetup) : null,
      tbtn('grid', 'Grilă', gridDialog),
      tbtn('wand', 'Generează', regenerate),
      tbtn('zoomout', 'Micșorează', () => { zoom = Math.max(0.6, +(zoom - 0.2).toFixed(1)); draw(); }),
      tbtn('zoomin', 'Mărește', () => { zoom = Math.min(2, +(zoom + 0.2).toFixed(1)); draw(); }),
      isPrint ? tbtn('eye', 'Previzualizare', preview) : null,
    ].filter(Boolean));
  }
  async function preview() {
    if (!sample && !isLabels()) return toast('Tabelul nu are înregistrări de arătat', 'err');
    // fișa: înregistrarea cea mai nouă; raportul: sursa lui (lista afișată = lista tabelului), fără parametri;
    // etichetele: cu contururile, ca pe coală
    const { reportPages } = await import('./reportui.js');
    const { previewReport } = await import('./reportview.js');
    const snapFm = structuredClone(migrateForm(fm));
    await previewReport({ t, fm: snapFm, render: o => reportPages(t, snapFm, { recs: fm.source?.kind === 'record' ? [sample] : cache.records, outline: isLabels(), ...o }) });
  }

  // ---- geometria: ecran (px pe lățimea de referință) sau pagina A4 la scară (mm -> px)
  function geom() {
    if (isPrint) {
      const G = pageGeom(fm), k = (REF_W * zoom) / (G.labels ? G.pw : 210); // eticheta: pe toată lățimea
      return { G, k, cw: G.colMm * k, rh: G.rowMm * k, scale: 0.3528 * k, fsize: 10 * 0.3528 * k, W: G.cw * k, left: G.ml * k, pageW: G.pw * k };
    }
    // formularul: marginile din stânga / dreapta strâng grila în lățimea de referință
    const M = marginsOf(fm, 0), W = Math.max(60, REF_W - M.l - M.r) * zoom;
    return { cw: W / fm.cols, rh: fm.rowH * zoom, scale: zoom, fsize: 14 * zoom, W, left: M.l * zoom, pageW: REF_W * zoom };
  }
  // Înălțimea afișată a secțiunii, în rânduri de grilă.
  function bandRows(x) {
    const b = bottom(x.s.items);
    if (x.s.h != null) return Math.max(x.s.h, b);
    if (x.key === 'detail') {
      if (isLabels()) { const G = pageGeom(fm); return Math.max(b, G.ch / G.rowMm); }
      if (!isPrint) return fm.sections.header?.visible || fm.sections.footer?.visible ? Math.max(b + 3, 6) : Math.max(b + 6, 20);
      if (fm.source?.kind === 'record') { const G = pageGeom(fm), per = G.ch / G.rowMm; return Math.max(1, Math.ceil((b + 1e-9) / per)) * per; }
      return Math.max(b + 2, 4);
    }
    return Math.max(b, 3);
  }

  // ---- previzualizarea casetelor calculate: înregistrarea cea mai nouă; în antete / subsoluri, totalurile pe toate
  const controlNames = () => allItems().filter(i => i.name).map(i => i.name);
  const paramNames = () => (isPrint ? (fm.params || []).map(p => p.prompt).filter(Boolean) : []);
  // casetele cu nume din Antetul / Subsolul raportului se văd în toate secțiunile (ca în raportul tipărit)
  let rcCache = null; // o dată pe desen
  const reportControls = () => {
    if (rcCache) return rcCache;
    const o = Object.fromEntries(paramNames().map(n => [n, '…']));
    if (!isPrint) return o;
    const its = [...fm.sections.reportHeader.items, ...fm.sections.reportFooter.items].filter(i => i.kind === 'calc' && i.name);
    for (let pass = 0; pass < 2; pass++) for (const it of its) { try { o[it.name] = evalExpr('=' + (it.expr || ''), { t, rows: cache.records, rec: cache.records[0] || null, controls: o }); } catch { o[it.name] = null; } }
    return (rcCache = o);
  };
  const exprCtx = key => ({ t, rec: key === 'detail' ? sample : null, rows: key === 'detail' ? null : cache.records, page: 1, pages: 1, current: 1, count: cache.records.length, now: new Date(), group: sample ? '(grupa)' : '', controls: reportControls() });
  const checkCalc = src => checkExpr(t, src, { controls: [...controlNames(), ...paramNames()], subs: subNames });

  function itemLabel(it) {
    const f = it.fid ? fieldOf(it.fid) : null;
    if (it.name) return it.name;
    switch (it.kind) {
      case 'field': return f ? f.name : 'câmp șters';
      case 'text': return it.text ? `„${it.text.length > 24 ? it.text.slice(0, 24) + '…' : it.text}”` : 'Etichetă';
      case 'calc': return '=' + (it.expr || '');
      case 'check': return '☑ ' + (f ? f.name : 'câmp șters');
      case 'subform': return 'Subformular: ' + (it.ref?.names?.form || it.ref?.names?.tab || '?');
      case 'chart': return 'Grafic: ' + ((t.charts || []).find(c => c.id === it.chartId)?.name || '?');
      default: return KIND_NAMES[it.kind] || it.kind;
    }
  }
  const linkLabel = it => {
    const head = it.ref?.names?.form || it.ref?.names?.tab || 'Subformular';
    if (it.links === 'pid') return `${head} · legat automat (subtabel)`;
    const pairs = (it.links || []).map(p => `${p.cn || '?'} = ${p.mn || '?'}`).join(', ');
    return pairs ? `${head} · ${pairs}` : `${head} · fără legătură`;
  };

  // ---- suprafața: benzile secțiunilor
  function draw() {
    rcCache = null;
    const g = geom();
    const surf = h('div', { class: 'fe-surf fe-bands' + (isPrint ? ' fe-page' : ''), style: `width:${g.pageW}px` });
    // atingerea scurtă pe un loc gol deselectează (la click, nu la apăsare: derularea nu reface desenul sub degete)
    surf.addEventListener('click', e => { if (e.target === surf) { sel = []; draw(); } });
    if (isPrint) {
      const ruler = h('div', { class: 'fe-ruler', style: `margin-left:${g.left}px;width:${g.W}px;height:${Math.max(12, g.G.mt * g.k * 0.8)}px` });
      for (let x = 0; x <= g.G.cw; x += 10) ruler.append(h('span', { style: `left:${x * g.k}px` }, x % 20 === 0 ? String(x) : ''));
      surf.append(ruler);
    }
    for (const x of secs()) surf.append(band(x, g));
    wrap.replaceChildren(surf);
    drawTools();
    drawProps();
  }
  function band(x, g) {
    const hidden = !x.s.visible, col = collapsed.has(x.key), n = x.s.items.length;
    const bar = h('div', { class: 'fe-band' + (hidden ? ' off' : '') + (curSec === x.key ? ' cur' : ''), 'data-sec': x.key },
      h('button', {
        type: 'button', class: 'icon-btn fe-bt', 'aria-label': col || hidden ? 'Deschide secțiunea' : 'Strânge secțiunea',
        onclick: () => {
          if (hidden) { x.s.visible = true; collapsed.delete(x.key); curSec = x.key; changed(); return; }
          if (col) collapsed.delete(x.key); else collapsed.add(x.key);
          draw();
        },
      }, icon(col || hidden ? 'right' : 'down')),
      h('span', { class: 'grow fe-bn', onclick: () => { curSec = x.key; draw(); } }, secName(x),
        hidden ? h('span', { class: 'muted small' }, ' (ascunsă)') : null, n ? h('span', { class: 'badge' }, String(n)) : null),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Proprietățile secțiunii ' + secName(x), onclick: () => sectionProps(x) }, icon('more')));
    if (hidden || col) return h('div', { class: 'fe-sband' }, bar);
    const rows = bandRows(x);
    const area = h('div', {
      class: 'fe-sec', 'data-sec': x.key,
      style: `margin-left:${g.left}px;width:${g.W}px;height:${rows * g.rh}px;background-size:${g.cw}px ${g.rh}px` + (x.s.bg ? `;background-color:${x.s.bg}` : ''),
    });
    area.addEventListener('click', e => { if (e.target === area) { curSec = x.key; sel = []; draw(); } });
    if (isPrint && x.key === 'detail' && fm.source?.kind === 'record') {
      const per = g.G.ch / g.G.rowMm;
      for (let p = 1; p * per < rows - 1e-9; p++) area.append(h('div', { class: 'fe-break', style: `top:${p * per * g.rh}px` }, `pagina ${p + 1}`));
    }
    for (const it of x.s.items) area.append(itemBox(it, x, g));
    const grip = h('div', { class: 'fe-grip', role: 'separator', 'aria-label': 'Înălțimea secțiunii ' + secName(x), title: 'Trage ca să schimbi înălțimea secțiunii' });
    gripDrag(grip, x, area, g);
    return h('div', { class: 'fe-sband' }, bar, area, grip);
  }

  function itemBox(it, x, g) {
    const f = it.fid ? fieldOf(it.fid) : null;
    // adâncimea: ca la desen (raport / formular), în ordinea (z, rând, coloană)
    const depth = stackOrder(x.s.items).indexOf(it) + 1;
    const box = h('div', {
      class: 'fe-item k-' + it.kind + (sel.includes(it.id) ? ' sel' : '') + (it.hidden ? ' hid' : ''),
      style: `left:${it.x * g.cw}px;top:${it.y * g.rh}px;width:${it.w * g.cw}px;height:${it.h * g.rh}px;font-size:${g.fsize}px;z-index:${depth}`,
    });
    const lab = text => h('div', { class: 'fe-lab' }, text);
    const val = h('div', { class: 'fe-val' });
    switch (it.kind) {
      case 'field': {
        const v = sample && f ? (it.fmt ? exprText(`=[${f.name}]`, { t, rec: sample }, it.fmt).text : show(f, getVal(t, sample, f))) : '';
        val.textContent = v || (f ? TYPES[f.type]?.label : 'câmp șters');
        if (f?.type === 'subtable') val.textContent = 'Subtabel: ' + f.name;
        if (it.showLabel !== false) box.append(lab(f ? f.name : '?'));
        box.append(val);
        break;
      }
      case 'text': val.textContent = it.text || 'Text'; box.append(val); break;
      case 'calc': {
        const r = exprText('=' + (it.expr || ''), exprCtx(x.key), it.fmt);
        val.textContent = r.error || !r.text ? '=' + (it.expr || '') : r.text;
        if (r.error) box.classList.add('err');
        box.title = '=' + (it.expr || '');
        if (it.showLabel && it.text) box.append(lab(it.text));
        box.append(val);
        break;
      }
      case 'check': val.textContent = (sample && f && getVal(t, sample, f) ? '☑ ' : '☐ ') + (f ? f.name : 'câmp șters'); box.append(val); break;
      case 'image': box.append(it.src ? h('img', { class: 'fe-img', src: it.src, alt: '', style: `object-fit:${it.fit === 'cover' ? 'cover' : 'contain'}` }) : h('div', { class: 'fe-val muted' }, 'Imagine')); break;
      case 'rect': break;
      case 'pagebreak': box.append(h('div', { class: 'fe-pb' }, 'salt de pagină')); break;
      case 'subform': if (it.showLabel !== false && it.text) box.append(lab(it.text)); box.append(h('div', { class: 'fe-val fe-sub' }, icon('table'), h('span', {}, linkLabel(it)))); break;
      case 'chart': {
        // graficul desenat cu înregistrările tabelului (în raport, la tipărire: ale grupei / raportului)
        const c = (t.charts || []).find(x => x.id === it.chartId);
        const w = Math.max(40, Math.round(it.w * g.cw)), hh = Math.max(30, Math.round(it.h * g.rh));
        if (!c) { box.append(h('div', { class: 'fe-val fe-sub' }, icon('chart'), h('span', {}, 'graficul nu mai există'))); box.classList.add('err'); break; }
        const holder = h('div', { class: 'fe-chart' });
        box.append(holder);
        Promise.all([import('./charts.js'), import('./chartdraw.js')]).then(([C, D]) => {
          const d = C.chartData(t, cache.records, c);
          holder.innerHTML = D.toSVG(D.buildScene(d, { w: isPrint ? w / g.k * 3.78 : w, h: isPrint ? hh / g.k * 3.78 : hh, theme: isPrint ? 'light' : 'dark' }));
        });
        break;
      }
      default: box.append(h('div', { class: 'fe-hr' }));
    }
    if (it.code && (it.kind === 'field' || it.kind === 'calc')) { // codul de bare / QR desenat cu valoarea de probă
      const w = Math.max(8, Math.round(it.w * g.cw)), hh = Math.max(8, Math.round(it.h * g.rh));
      const c = h('canvas', { class: 'fe-code', width: w * 2, height: hh * 2, style: `width:${w}px;height:${hh}px` });
      const text = val.textContent && !/^=/.test(val.textContent) && !(f && val.textContent === TYPES[f.type]?.label) ? val.textContent : '12345678';
      import('./barcode.js').then(B => { const cg = c.getContext('2d'); if (!B.drawCode(cg, it.code, text, 0, 0, c.width, c.height)) { cg.fillStyle = '#b42318'; cg.font = '20px sans-serif'; cg.fillText('#Cod', 4, 24); } });
      box.replaceChildren(c);
    }
    styleCell(box, it, g.scale);
    const handle = h('div', { class: 'fe-h', 'aria-label': 'Redimensionează' });
    box._it = it;
    box.append(handle);
    drag(box, it, false, g, x);
    drag(handle, it, true, g, x);
    return box;
  }
  const markSel = () => wrap.querySelectorAll('.fe-item').forEach(b => b.classList.toggle('sel', sel.includes(b._it?.id)));

  // Elementele de sub cel redimensionat (care încep sub el și se suprapun pe orizontală) coboară odată cu
  // marginea lui de jos, ca să nu fie acoperite.
  function below(items, it, o) {
    const bot = o.y + o.h;
    return items.filter(x => x !== it && x.y >= bot - 1e-9 && x.x < o.x + o.w && x.x + x.w > o.x).map(x => ({ x, y: x.y }));
  }
  // Secțiunea de sub deget: zona ei sau bara ei (și a celor strânse / ascunse).
  function dropTarget(cy) {
    for (const a of wrap.querySelectorAll('.fe-sec, .fe-band')) {
      const r = a.getBoundingClientRect();
      if (cy >= r.top && cy <= r.bottom) return { key: a.dataset.sec, area: a.classList.contains('fe-sec') ? a : null, r };
    }
    return null;
  }
  function moveTo(it, fromKey, toKey, y) {
    const from = secOf(fromKey), to = secOf(toKey);
    if (!from || !to || from === to) return;
    const i = from.s.items.indexOf(it);
    if (i >= 0) from.s.items.splice(i, 1);
    it.y = Math.max(0, y ?? bottom(to.s.items));
    to.s.items.push(it);
    if (!to.s.visible) to.s.visible = true;
    collapsed.delete(toKey);
    curSec = toKey;
  }
  function drag(node, it, resize, g, x) {
    node.addEventListener('pointerdown', e => {
      e.stopPropagation();
      e.preventDefault();
      if (panning()) return; // al doilea deget: derulare, nu tragere
      try { node.setPointerCapture(e.pointerId); } catch { /* evenimente sintetice */ }
      if (multi && !resize) {
        sel = sel.includes(it.id) ? sel.filter(i => i !== it.id) : [...sel, it.id];
        curSec = x.key; markSel(); drawProps();
        if (!sel.includes(it.id)) return;
      } else if (!(sel.length > 1 && sel.includes(it.id) && !resize) && (sel.length !== 1 || sel[0] !== it.id)) {
        sel = [it.id]; curSec = x.key; markSel(); drawProps();
      }
      const box = resize ? node.parentNode : node;
      const sx = e.clientX, sy = e.clientY, r0 = box.getBoundingClientRect();
      const grabDy = (sy - r0.top) / g.rh;
      const group = !resize && sel.length > 1 ? sel.map(locate).filter(l => l && l.x.key === x.key).map(l => l.it) : [it];
      const orig = new Map(group.map(m => [m, { x: m.x, y: m.y, w: m.w, h: m.h }]));
      const o = orig.get(it);
      const pushed = resize ? below(x.s.items, it, o) : [];
      const boxOf = new Map([...wrap.querySelectorAll('.fe-item')].map(b => [b._it, b]));
      let moved = false, cancelled = false;
      const place = m => { const b = boxOf.get(m); if (!b) return; b.style.left = m.x * g.cw + 'px'; b.style.top = m.y * g.rh + 'px'; b.style.width = m.w * g.cw + 'px'; b.style.height = m.h * g.rh + 'px'; };
      const mv = ev => {
        if (cancelled) return;
        if (panning()) { // a apărut al doilea deget: elementele revin la locul lor
          cancelled = true;
          for (const m of group) { Object.assign(m, orig.get(m)); place(m); }
          for (const p of pushed) { p.x.y = p.y; place(p.x); }
          return;
        }
        const dx = (ev.clientX - sx) / g.cw, dy = (ev.clientY - sy) / g.rh;
        if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3) moved = true;
        if (resize) {
          it.w = Math.min(fm.cols - it.x, Math.max(step(), snapV(o.w + dx)));
          it.h = Math.max(step(), snapV(o.h + dy));
          const dh = it.h - o.h;
          for (const p of pushed) { p.x.y = Math.max(0, p.y + dh); place(p.x); }
          place(it);
        } else {
          for (const m of group) {
            const q = orig.get(m);
            m.x = Math.min(fm.cols - m.w, Math.max(0, snapV(q.x + dx)));
            m.y = snapV(q.y + dy); // poate ieși din secțiune: la ridicare trece în secțiunea de sub deget
            place(m);
          }
        }
      };
      const up = ev => {
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
        if (cancelled) return;
        if (!resize && moved && group.length === 1) {
          const tg = dropTarget(ev.clientY);
          if (tg && tg.key !== x.key) moveTo(it, x.key, tg.key, tg.area ? snapV((ev.clientY - tg.r.top) / g.rh - grabDy) : null);
        }
        for (const m of group) m.y = Math.max(0, m.y);
        changed();
      };
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', up);
      document.addEventListener('pointercancel', up);
    });
  }
  function gripDrag(grip, x, area, g) {
    grip.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (panning()) return;
      try { grip.setPointerCapture(e.pointerId); } catch { /* evenimente sintetice */ }
      const sy = e.clientY, o = bandRows(x), min = Math.max(step(), bottom(x.s.items));
      let rows = o;
      // marginea prinsă se vede: mânerul colorat, secțiunea conturată și eticheta cu înălțimea (mm la tipărire, rânduri pe ecran)
      const band = grip.parentNode;
      const tip = h('span', { class: 'fe-grip-tip', role: 'status' });
      const hText = () => (isPrint ? `${String(+(rows * fm.rowH).toFixed(1)).replace('.', ',')} mm` : `${String(+rows.toFixed(2)).replace('.', ',')} ${rows === 1 ? 'rând' : 'rânduri'}`);
      const showTip = () => { tip.textContent = `${secName(x)}: ${hText()}`; };
      grip.classList.add('on'); band?.classList.add('resizing');
      showTip(); grip.append(tip);
      navigator.vibrate?.(15);
      const mv = ev => { rows = Math.max(min, snapV(o + (ev.clientY - sy) / g.rh)); area.style.height = rows * g.rh + 'px'; showTip(); };
      const up = () => {
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
        grip.classList.remove('on'); band?.classList.remove('resizing'); tip.remove();
        if (rows !== o) x.s.h = rows;
        changed();
      };
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', up);
      document.addEventListener('pointercancel', up);
    });
  }

  // ---- proprietățile secțiunii
  async function sectionProps(x) {
    const s = { ...x.s };
    delete s.items;
    const isDetail = x.key === 'detail', isGroupH = /^gh/.test(x.key), pageHF = ['pageHeader', 'pageFooter'].includes(x.key);
    const color = (key, label) => {
      const inp = h('input', { type: 'color', class: 'colorpick', value: s[key] || '#ffffff', oninput: e => { s[key] = e.target.value; } });
      return fieldRow(label, h('div', { class: 'fe-row' }, inp, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { s[key] = ''; inp.value = '#ffffff'; } }, 'Fără')));
    };
    const sw2 = (key, label) => h('label', { class: 'checkrow' }, switchEl(!!s[key], v => { s[key] = v; }), h('span', {}, label));
    // „O fișă pe înregistrare”: fiecare înregistrare e un raport separat, deci începe mereu pe o pagină nouă
    const perRecord = isPrint && !isLabels() && fm.source?.kind === 'record' && !pageHF;
    let toSource = false;
    const ok = await modal({
      title: secName(x),
      body: close => h('div', { class: 'stack fe-secprops' },
        !isDetail ? sw2('visible', 'Secțiunea se vede') : null,
        fieldRow('Înălțimea (rânduri de grilă; gol = după elemente)', h('input', { type: 'number', min: 0, step: step(), value: s.h ?? '', placeholder: 'automat', oninput: e => { s.h = e.target.value === '' ? null : Math.max(0, +e.target.value); } })),
        color('bg', 'Culoarea de fond'),
        isDetail || /^g[hf]/.test(x.key) ? color('altBg', 'Culoare alternativă (rândurile pare)') : null,
        sw2('canGrow', 'Poate crește (după conținut)'),
        sw2('canShrink', 'Poate scădea (elementele goale nu ocupă loc)'),
        isPrint && !pageHF ? fieldRow('Pagină nouă', h('select', { onchange: e => { s.forceNew = e.target.value; } },
          [['none', 'Nu'], ['before', 'Înainte de secțiune'], ['after', 'După secțiune'], ['both', 'Înainte și după']].map(([k, l]) => h('option', { value: k, selected: s.forceNew === k }, l)))) : null,
        perRecord ? h('div', { class: 'fe-note' },
          h('p', { class: 'small' }, 'Sursa raportului este „O fișă pe înregistrare”: fiecare înregistrare se tipărește separat și începe pe o pagină nouă, oricum ar fi „Pagină nouă”. Ca înregistrările să vină una după alta, alege sursa „Tot tabelul”, „Lista afișată acum” sau „O selecție salvată”.'),
          h('button', { type: 'button', class: 'btn sm', onclick: () => { toSource = true; close(false); } }, 'Schimbă sursa…')) : null,
        isPrint && !pageHF ? sw2('keepTogether', 'Păstrează secțiunea pe aceeași pagină') : null,
        !isPrint && !isDetail ? sw2('fixed', 'Fix pe ecran (nu se derulează cu formularul)') : null,
        isPrint && isGroupH ? sw2('repeat', 'Repetă antetul grupei pe fiecare pagină') : null),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Aplică', value: true, cls: 'primary' }],
    });
    if (toSource) { Object.assign(x.s, s); changed(); return reportDialog(); }
    if (!ok) return;
    Object.assign(x.s, s);
    if (x.s.h != null) x.s.h = Math.max(x.s.h, bottom(x.s.items));
    curSec = x.key;
    changed();
  }

  // ---- proprietățile elementelor alese
  // Bara de stil: mărimea, B / I și culorile (pătrate) pe un rând; alinierea textului (iconuri) pe al doilea.
  // Un buton de aliniere apăsat din nou revine la implicit. only = 'colors': doar culorile (dreptunghiul).
  const pbtn = (ic, label, on, run) => h('button', {
    type: 'button', class: 'icon-btn fe-tb' + (on ? ' on' : ''), 'aria-label': label, title: label, 'aria-pressed': String(!!on),
    onclick: () => { run(); changed(); },
  }, typeof ic === 'string' ? icon(ic) : ic);
  const tgroup = (cap, ...btns) => h('div', { class: 'fe-tgroup', role: 'group', 'aria-label': cap || null }, cap ? h('span', { class: 'fe-tcap' }, cap) : null, ...btns);
  function styleBox(title, s, withV, only = '') {
    const color = (key, ic, label) => h('span', { class: 'fe-color' + (s[key] ? '' : ' none'), title: label },
      icon(ic),
      h('span', { class: 'fe-sw-wrap' },
        h('input', { type: 'color', class: 'fe-sw', 'aria-label': label, value: s[key] || '#888888', oninput: e => { s[key] = e.target.value; e.target.closest('.fe-color').classList.remove('none'); }, onchange: changed }),
        s[key] ? h('button', { type: 'button', class: 'fe-sw-x', 'aria-label': label + ': fără culoare', title: 'Fără culoare', onclick: () => { s[key] = ''; changed(); } }, icon('x')) : null));
    const pick = (key, cap, opts) => tgroup(cap, ...opts.map(([k, ic, l]) => pbtn(ic, l, (s[key] || '') === k || (k === 'top' && !s[key]), () => { s[key] = s[key] === k || k === 'top' ? '' : k; })));
    const colors = tgroup('', color('color', only ? 'edit' : 'c-text', only ? 'Culoarea chenarului' : 'Culoarea textului'), color('bg', 'c-fill', 'Culoarea fondului'));
    if (only === 'colors') return h('div', { class: 'fe-style' }, h('div', { class: 'flabel' }, title), h('div', { class: 'fe-tbar' }, colors));
    return h('div', { class: 'fe-style' },
      h('div', { class: 'flabel' }, title),
      h('div', { class: 'fe-tbar' },
        h('select', { class: 'fe-size', 'aria-label': 'Mărimea textului', title: 'Mărimea textului', onchange: e => { s.size = e.target.value; changed(); } }, (isPrint ? PT_SIZES : SIZES).map(z => h('option', { value: z, selected: String(s.size) === z }, z ? z + (isPrint ? ' pt' : ' px') : 'Mărime impl.'))),
        tgroup('', pbtn(h('b', {}, 'B'), 'Aldin', s.b, () => { s.b = !s.b; }), pbtn(h('i', {}, 'I'), 'Cursiv', s.i, () => { s.i = !s.i; })),
        colors),
      h('div', { class: 'fe-tbar' },
        pick('align', 'Aliniere', [['left', 'al-left', 'Aliniat la stânga'], ['center', 'al-center', 'Centrat'], ['right', 'al-right', 'Aliniat la dreapta']]),
        withV ? pick('valign', '', [['top', 'va-top', 'Sus'], ['middle', 'va-middle', 'La mijloc (pe verticală)'], ['bottom', 'va-bottom', 'Jos']]) : null));
  }
  const sw = (on, label, set) => h('label', { class: 'checkrow' }, switchEl(on, v => { set(v); changed(); }), h('span', {}, label));
  // Mutarea cu un pas (săgețile) și adâncimea (în față / în spate), pe un rând de iconuri
  const nudge = list => h('div', { class: 'fe-tbar fe-nudge' },
    tgroup('Mută', ...[['left', -1, 0, 'stânga'], ['up', 0, -1, 'sus'], ['down', 0, 1, 'jos'], ['right', 1, 0, 'dreapta']].map(([ic, dx, dy, l]) => pbtn(ic, 'Mută la ' + l, false,
      () => { for (const it of list) { it.x = Math.min(fm.cols - it.w, Math.max(0, it.x + dx * step())); it.y = Math.max(0, it.y + dy * step()); } }))),
    tgroup('Adâncime', ...[['z-front', 'front', 'Adu în față'], ['z-up', 'up', 'Un nivel mai în față'], ['z-down', 'down', 'Un nivel mai în spate'], ['z-back', 'back', 'Trimite în spate']]
      .map(([ic, how, l]) => pbtn(ic, l, false, () => restack(list.map(it => locate(it.id)).filter(Boolean), how)))));
  // Adâncimea elementelor (z): ordinea de desen a secțiunii, refăcută (z = 0, 1, 2…) după mutarea celor alese.
  // Un nivel = peste / sub primul element suprapus; nimic suprapus în acea direcție -> nu se schimbă nimic.
  function restack(list, how) {
    const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    let moved = false;
    for (const key of new Set(list.map(l => l.x.key))) {
      const sx = secOf(key), arr = stackOrder(sx.s.items), before = arr.slice();
      const chosen = new Set(list.filter(l => l.x.key === key).map(l => l.it));
      let res = arr;
      if (how === 'front') res = [...arr.filter(m => !chosen.has(m)), ...arr.filter(m => chosen.has(m))];
      else if (how === 'back') res = [...arr.filter(m => chosen.has(m)), ...arr.filter(m => !chosen.has(m))];
      else if (how === 'up') {
        for (const m of arr.filter(m => chosen.has(m)).reverse()) {
          const i = res.indexOf(m), j = res.findIndex((o, k) => k > i && !chosen.has(o) && over(o, m));
          if (j > i) { res.splice(i, 1); res.splice(j, 0, m); }
        }
      } else {
        for (const m of arr.filter(m => chosen.has(m))) {
          const i = res.indexOf(m);
          let j = -1;
          for (let k = i - 1; k >= 0; k--) if (!chosen.has(res[k]) && over(res[k], m)) { j = k; break; }
          if (j >= 0) { res.splice(i, 1); res.splice(j, 0, m); }
        }
      }
      if (res.some((m, i) => m !== before[i])) moved = true;
      res.forEach((m, i) => { m.z = i; });
    }
    if (!moved) toast(how === 'up' || how === 'down' ? 'Niciun element suprapus în acea direcție' : how === 'front' ? 'Este deja în față' : 'Este deja în spate');
  }
  const sectionSelect = (cur, onPick) => h('select', { 'aria-label': 'Secțiunea', onchange: e => { if (e.target.value) onPick(e.target.value); } },
    !cur ? h('option', { value: '', selected: true }, 'Alege…') : null,
    secs().map(x => h('option', { value: x.key, selected: x.key === cur }, secName(x) + (x.s.visible ? '' : ' (ascunsă)'))));
  function removeItems(list) {
    for (const { it, x } of list) { const i = x.s.items.indexOf(it); if (i >= 0) x.s.items.splice(i, 1); }
    sel = [];
    changed();
  }

  function drawProps() {
    const list = sel.map(locate).filter(Boolean);
    if (!list.length) {
      const cs = secOf(curSec);
      // fără element ales: un rând scurt; cum se lucrează cu macheta, sub „?”
      props.replaceChildren(...helpTitle('p', { class: 'muted small' }, cs ? `Elementele noi se adaugă în „${secName(cs)}”.` : 'Atinge un element ca să-l alegi.',
        'Atinge un element ca să-l alegi; trage-l ca să-l muți (și în altă secțiune), iar colțul din dreapta-jos îl redimensionează.',
        'Bara fiecărei secțiuni are ⋮ cu proprietățile ei; marginea de jos îi schimbă înălțimea. Cu două degete derulezi macheta (și pe elemente).').filter(Boolean));
      return;
    }
    if (list.length > 1) { multiProps(list); return; }
    const { it, x } = list[0];
    const f = it.fid ? fieldOf(it.fid) : null;
    const num = (key, label) => fieldRow(label, h('input', {
      type: 'number', step: step(), min: 0, value: it[key],
      onchange: e => { const v = Math.max(key === 'w' || key === 'h' ? step() : 0, snapV(parseFloat(e.target.value) || 0)); it[key] = key === 'x' ? Math.min(v, fm.cols - it.w) : key === 'w' ? Math.min(v, fm.cols - it.x) : v; changed(); },
    }));
    const tabs = h('div', { class: 'seg fe-ptabs', role: 'tablist' }, [['format', 'Format'], ['data', 'Date'], ['other', 'Altele']].map(([k, l]) => h('button', {
      type: 'button', role: 'tab', class: propTab === k ? 'on' : '', 'aria-selected': String(propTab === k), onclick: () => { propTab = k; drawProps(); },
    }, l)));
    const head = h('div', { class: 'fe-ph' },
      h('div', {}, h('b', {}, itemLabel(it)), h('div', { class: 'small muted' }, `${KIND_NAMES[it.kind] || it.kind} · ${secName(x)}`)),
      h('button', { type: 'button', class: 'btn danger ghost sm', onclick: () => removeItems(list) }, icon('trash'), 'Scoate'));
    const hasLabel = ['field', 'calc', 'subform'].includes(it.kind);
    const isNumF = !!f && (NUMERIC.includes(f.type) || (f.type === 'formula' && (f.fres || 'number') === 'number'));
    const fmtOK = it.kind === 'calc' || (it.kind === 'field' && !!f && (isNumF || ['date', 'datetime', 'bool'].includes(f.type)));
    let body;
    if (propTab === 'format') {
      body = [
        h('div', { class: 'two four' }, num('x', 'Coloana'), num('y', 'Rândul'), num('w', 'Lățime'), num('h', 'Înălțime')),
        nudge([it]),
        it.kind === 'text' ? fieldRow('Textul', h('textarea', { rows: 2, value: it.text, oninput: e => { it.text = e.target.value; }, onchange: changed })) : null,
        hasLabel ? sw(it.kind === 'field' ? it.showLabel !== false : !!it.showLabel, it.kind === 'field' ? 'Arată numele câmpului' : 'Arată eticheta', v => { it.showLabel = v; }) : null,
        (it.kind === 'calc' || it.kind === 'subform') && it.showLabel ? fieldRow('Eticheta', h('input', { type: 'text', value: it.text || '', oninput: e => { it.text = e.target.value; }, onchange: changed })) : null,
        (it.kind === 'field' && it.showLabel !== false) || (it.kind === 'calc' && it.showLabel) ? fieldRow('Poziția numelui', h('div', { class: 'seg' }, [['top', 'Deasupra'], ['left', 'În stânga']].map(([k, l]) => h('button', {
          type: 'button', class: (it.labelPos || 'top') === k ? 'on' : '', onclick: () => { it.labelPos = k; changed(); },
        }, l)))) : null,
        fmtOK ? fieldRow('Formatul (număr / dată)', h('input', { type: 'text', list: 'fe-fmts', value: it.fmt || '', placeholder: 'ca în câmp', onchange: e => { it.fmt = e.target.value.trim(); changed(); } }),
          h('datalist', { id: 'fe-fmts' }, FMT_PRESETS.map(p => h('option', { value: p })))) : null,
        isPrint && (it.kind === 'field' || it.kind === 'calc') ? fieldRow('Afișează ca', h('div', { class: 'seg' }, [['', 'Text'], ['code128', 'Cod de bare'], ['qr', 'Cod QR']].map(([k, l]) => h('button', {
          type: 'button', class: (it.code || '') === k ? 'on' : '', onclick: () => { it.code = k; if (k && it.kind === 'field') it.showLabel = false; changed(); },
        }, l)))) : null,
        it.kind === 'image' ? fieldRow('Încadrarea', h('div', { class: 'seg' }, [['contain', 'Întreagă'], ['cover', 'Umple caseta']].map(([k, l]) => h('button', {
          type: 'button', class: (it.fit || 'contain') === k ? 'on' : '', onclick: () => { it.fit = k; changed(); },
        }, l)))) : null,
        it.kind === 'image' ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => pickImage(it) }, icon('camera'), 'Alege altă imagine') : null,
        hasLabel && (it.kind === 'field' ? it.showLabel !== false : it.showLabel) ? styleBox('Stilul numelui', it.ls, false) : null,
        !['line', 'image', 'pagebreak'].includes(it.kind) ? styleBox(it.kind === 'rect' ? 'Culorile (chenar și fond)' : it.kind === 'text' ? 'Stilul textului' : 'Stilul valorii', it.vs, it.kind !== 'rect', it.kind === 'rect' ? 'colors' : '') : null,
        ['field', 'calc', 'text', 'subform'].includes(it.kind) ? sw(it.canGrow !== false, 'Poate crește (textul lung nu se taie)', v => { it.canGrow = v; }) : null,
        ['field', 'calc', 'text', 'subform'].includes(it.kind) ? sw(!!it.canShrink, 'Poate scădea (gol = nu ocupă loc)', v => { it.canShrink = v; }) : null,
        isPrint && ['field', 'calc'].includes(it.kind) ? sw(!!it.hideDup, 'Ascunde valorile repetate (ca la rândul de deasupra)', v => { it.hideDup = v; }) : null,
        !['line', 'pagebreak', 'rect'].includes(it.kind) ? sw(!!it.border, 'Chenar', v => { it.border = v; }) : null,
        !['line', 'pagebreak', 'image'].includes(it.kind) ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => copyStyle(it) }, icon('copy'), 'Copiază stilul la…') : null,
      ];
    } else if (propTab === 'data') {
      body = dataTab(it, x, f, isNumF);
    } else {
      body = [
        fieldRow('Numele controlului (în expresii: [Nume])', h('input', { type: 'text', value: it.name || '', placeholder: itemLabel({ ...it, name: '' }), onchange: e => { it.name = e.target.value.trim(); changed(); } })),
        sw(!it.hidden, 'Vizibil', v => { it.hidden = !v; }),
        fieldRow('Secțiunea', sectionSelect(x.key, k => { moveTo(it, x.key, k, null); changed(); })),
        h('div', { class: 'fe-row' },
          h('button', { type: 'button', class: 'btn ghost sm', onclick: () => copy(list) }, icon('copy'), 'Copiază'),
          h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { copy(list, true); curSec = x.key; paste(); } }, icon('plus'), 'Dublează')),
      ];
    }
    props.replaceChildren(head, tabs, ...body.filter(Boolean));
  }

  function dataTab(it, x, f, isNumF) {
    const out = [];
    if (it.kind === 'field' || it.kind === 'check') {
      const opts = it.kind === 'check' ? t.fields.filter(g => g.type === 'bool' || (g.type === 'formula' && g.fres === 'bool')) : t.fields;
      out.push(fieldRow(it.kind === 'check' ? 'Câmpul Da/Nu' : 'Câmpul', h('select', { onchange: e => { it.fid = e.target.value; changed(); } },
        !f ? h('option', { value: '', selected: true }, 'câmp șters – alege altul') : null,
        opts.map(g => h('option', { value: g.id, selected: g.id === it.fid }, g.name)))));
    }
    if (it.kind === 'calc') {
      const ta = h('textarea', { class: 'fx-src', rows: 2, spellcheck: 'false', autocapitalize: 'off', value: '=' + (it.expr || ''), placeholder: '=SUM([Sumă])' });
      const msg = h('div', { class: 'fx-msg' });
      const check = () => {
        const bad = checkCalc(ta.value);
        msg.className = 'fx-msg ' + (bad ? 'err' : 'ok');
        msg.replaceChildren(icon(bad ? 'warn' : 'check'), h('span', {}, bad ? bad.message : 'Rezultat: ' + (exprText(ta.value, exprCtx(x.key), it.fmt).text || '(gol)')));
      };
      ta.addEventListener('input', check);
      ta.addEventListener('change', () => { it.expr = ta.value.replace(/^\s*=/, '').trim(); changed(); });
      if (String(it.expr || '').trim()) check(); else msg.replaceChildren('Scrie expresia sau deschide editorul.');
      out.push(fieldRow('Expresia', ta), msg,
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => exprEditor(it, x) }, icon('edit'), 'Editorul de expresii…'),
        h('p', { class: 'muted small' }, x.key === 'detail' ? 'În Detaliu, expresia se calculează pentru fiecare înregistrare.' : 'În antete și subsoluri, SUM([Câmp]), COUNT(*), AVG, MIN, MAX se fac pe toate înregistrările grupei / raportului.'));
    }
    if (isPrint && (it.kind === 'calc' || (it.kind === 'field' && isNumF))) {
      out.push(fieldRow('Total cumulat', h('div', { class: 'seg' }, [['none', 'Nu'], ['group', 'Pe grupă'], ['all', 'Pe tot raportul']].map(([k, l]) => h('button', {
        type: 'button', class: (it.runningSum || 'none') === k ? 'on' : '', onclick: () => { it.runningSum = k; changed(); },
      }, l)))));
    }
    if (it.kind === 'subform') {
      out.push(h('p', {}, linkLabel(it)),
        h('div', { class: 'fe-row' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => subformWizard(it, x) }, icon('link'), 'Schimbă legătura…')),
        h('p', { class: 'muted small' }, 'Subformularul arată înregistrările din tabelul lui care au aceleași valori în câmpurile legate.'),
        isPrint ? fieldRow('Fără înregistrări legate, scrie', h('input', { type: 'text', value: it.noData || '', placeholder: 'nimic (cu „Poate scădea”: nu ocupă loc)', onchange: e => { it.noData = e.target.value.trim(); changed(); } })) : null);
    }
    if (it.kind === 'chart') {
      out.push(fieldRow('Graficul', h('select', { onchange: e => { it.chartId = e.target.value; changed(); } },
        (t.charts || []).map(c => h('option', { value: c.id, selected: c.id === it.chartId }, c.name)))),
      h('p', { class: 'muted small' }, 'În raport, graficul se desenează cu datele grupei sau ale raportului.'));
    }
    if (!out.length) out.push(h('p', { class: 'muted small' }, 'Elementul nu are date legate.'));
    return out;
  }

  async function exprEditor(it, x) {
    const fd = { id: '__expr', name: '', type: 'formula', formula: it.expr || '', fres: 'text' };
    const ok = await modal({
      title: 'Expresia casetei',
      body: formulaEditor(t, fd, cache.records, null, {
        report: true, noType: true,
        check: src => checkCalc('=' + src),
        preview: src => exprText('=' + src, exprCtx(x.key), it.fmt).text,
      }),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Folosește', value: true, cls: 'primary' }],
    });
    if (!ok) return;
    it.expr = String(fd.formula || '').replace(/^\s*=/, '').trim();
    changed();
  }

  function multiProps(list) {
    const items = list.map(l => l.it), ref = items[0];
    const act = (ic, label, run) => pbtn(ic, label, false, run);
    const distribute = (pos, size) => {
      const s = items.slice().sort((a, b) => a[pos] - b[pos]);
      const first = s[0], lastI = s[s.length - 1];
      const free = (lastI[pos] + lastI[size]) - first[pos] - s.reduce((n, m) => n + m[size], 0);
      const gap = free / (s.length - 1);
      let p = first[pos];
      for (const m of s) { m[pos] = Math.max(0, snapV(p)); p += m[size] + gap; }
    };
    props.replaceChildren(...[
      h('div', { class: 'fe-ph' }, h('b', {}, `${items.length} elemente alese`),
        h('button', { type: 'button', class: 'btn danger ghost sm', onclick: () => removeItems(list) }, icon('trash'), 'Scoate')),
      h('div', { class: 'flabel' }, 'Aliniere, mărime și spațiere (după primul ales)'),
      h('div', { class: 'fe-tbar' },
        tgroup('',
          act('ob-left', 'Aliniază la stânga', () => items.forEach(m => { m.x = ref.x; })),
          act('ob-center', 'Centrează pe orizontală', () => items.forEach(m => { m.x = Math.max(0, Math.min(fm.cols - m.w, snapV(ref.x + ref.w / 2 - m.w / 2))); })),
          act('ob-right', 'Aliniază la dreapta', () => items.forEach(m => { m.x = Math.max(0, ref.x + ref.w - m.w); }))),
        tgroup('',
          act('ob-top', 'Aliniază sus', () => items.forEach(m => { m.y = ref.y; })),
          act('ob-middle', 'Centrează pe verticală', () => items.forEach(m => { m.y = Math.max(0, snapV(ref.y + ref.h / 2 - m.h / 2)); })),
          act('ob-bottom', 'Aliniază jos', () => items.forEach(m => { m.y = Math.max(0, ref.y + ref.h - m.h); })))),
      h('div', { class: 'fe-tbar' },
        tgroup('',
          act('same-w', 'Aceeași lățime', () => items.forEach(m => { m.w = Math.min(ref.w, fm.cols - m.x); })),
          act('same-h', 'Aceeași înălțime', () => items.forEach(m => { m.h = ref.h; }))),
        items.length > 2 ? tgroup('',
          act('dist-h', 'Distribuie pe orizontală', () => distribute('x', 'w')),
          act('dist-v', 'Distribuie pe verticală', () => distribute('y', 'h'))) : null),
      nudge(items),
      fieldRow('Mută în secțiunea', sectionSelect('', k => { for (const l of list) moveTo(l.it, l.x.key, k, null); changed(); })),
      h('div', { class: 'fe-row' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => copy(list) }, icon('copy'), 'Copiază')),
    ].filter(Boolean));
  }

  function copy(list, quiet = false) {
    clip = list.map(l => structuredClone(l.it));
    if (!quiet) toast(list.length === 1 ? 'Element copiat' : `${list.length} elemente copiate`);
    drawTools();
  }
  function paste() {
    if (!clip?.length) return;
    const to = secOf(curSec) || secOf('detail');
    const minY = Math.min(...clip.map(c => c.y)), y0 = bottom(to.s.items);
    const fresh = clip.map(c => ({ ...structuredClone(c), id: uid(), y: c.y - minY + y0 }));
    to.s.items.push(...fresh);
    if (!to.s.visible) to.s.visible = true;
    collapsed.delete(to.key);
    sel = fresh.map(c => c.id);
    changed();
  }
  async function structure() {
    const rows = secs().flatMap(x => [
      { label: secName(x) + (x.s.visible ? '' : ' (ascunsă)'), sub: x.s.items.length ? `${x.s.items.length} elemente` : 'goală', icon: 'grid', value: { sec: x.key } },
      ...x.s.items.map(it => ({ label: '› ' + itemLabel(it), sub: KIND_NAMES[it.kind] || it.kind, icon: it.kind === 'subform' ? 'table' : it.kind === 'text' ? 'text' : 'design', value: { id: it.id, sec: x.key } })),
    ]);
    const it = await sheet('Structura machetei', rows);
    if (!it) return;
    curSec = it.value.sec;
    collapsed.delete(curSec);
    const s = secOf(curSec);
    if (s && !s.s.visible && it.value.id) s.s.visible = true;
    sel = it.value.id ? [it.value.id] : [];
    draw();
    wrap.querySelector('.fe-item.sel, .fe-band.cur')?.scrollIntoView?.({ block: 'center' });
  }
  async function copyStyle(src) {
    const others = allItems().filter(i => i !== src && i.kind === src.kind);
    if (!others.length) return toast('Nu există alte elemente de același fel');
    const it = await sheet('Copiază stilul la', [
      { label: `Toate (${others.length})`, icon: 'check', value: others },
      ...others.map(o => ({ label: itemLabel(o), value: [o] })),
    ]);
    if (!it) return;
    for (const o of it.value) { o.ls = structuredClone(src.ls); o.vs = structuredClone(src.vs); o.border = src.border; o.labelPos = src.labelPos; o.showLabel = src.showLabel; }
    changed();
    toast('Stil copiat');
  }

  // ---- adăugare: controalele, ca în Access
  async function addItem() {
    const to = secOf(curSec) || secOf('detail');
    const placed = new Set(allItems().map(i => i.fid).filter(Boolean));
    const free = t.fields.filter(f => !placed.has(f.id));
    const bools = t.fields.filter(f => f.type === 'bool' || (f.type === 'formula' && f.fres === 'bool'));
    const it = await sheet(`Adaugă în „${secName(to)}”`, [
      ...free.map(f => ({ label: f.name, sub: 'Casetă legată de câmp', icon: 'design', value: { kind: 'field', f } })),
      { label: 'Text fix (etichetă: titlu, notă)', icon: 'text', value: { kind: 'text' } },
      { label: 'Casetă calculată (=expresie)', sub: 'ex. ="Pagina " & [Page] & " din " & [Pages], =SUM([Sumă])', icon: 'edit', value: { kind: 'calc' } },
      bools.length ? { label: 'Casetă de bifare', sub: 'pentru un câmp Da/Nu', icon: 'check', value: { kind: 'check' } } : null,
      { label: 'Imagine fixă (logo)', icon: 'camera', value: { kind: 'image' } },
      { label: 'Dreptunghi', icon: 'grid', value: { kind: 'rect' } },
      { label: 'Linie de separare', icon: 'minus', value: { kind: 'line' } },
      isPrint ? { label: 'Salt de pagină', icon: 'report', value: { kind: 'pagebreak' } } : null,
      { label: isPrint ? 'Subraport (legat prin câmpuri)' : 'Subformular (legat prin câmpuri)', sub: 'un formular sau raport al oricărui tabel', icon: 'table', value: { kind: 'subform' } },
      (t.charts || []).length ? { label: 'Grafic', sub: 'unul din graficele tabelului', icon: 'chart', value: { kind: 'chart' } } : null,
      { label: 'Grafic nou (după un câmp)…', sub: 'se adaugă și în Grafice, unde îl poți modifica', icon: 'chart', value: { kind: 'newchart' } },
    ]);
    if (!it) return;
    const v = it.value, base = { y: bottom(to.s.items), w: fm.cols };
    let n = null;
    if (v.kind === 'field') n = newItem('field', { ...base, fid: v.f.id, h: (isPrint ? printH : fieldH)(v.f) });
    else if (v.kind === 'text') n = newItem('text', { ...base, text: 'Titlu', h: 2, vs: { ...emptyStyle(), size: isPrint ? '14' : '18', b: true } });
    else if (v.kind === 'calc') n = newItem('calc', { ...base, expr: '', showLabel: false, h: 2 });
    else if (v.kind === 'check') {
      const pick = bools.length === 1 ? { value: bools[0] } : await sheet('Câmpul Da/Nu', bools.map(f => ({ label: f.name, value: f })));
      if (!pick) return;
      n = newItem('check', { ...base, fid: pick.value.id, h: 2, w: Math.min(fm.cols, 6) });
    } else if (v.kind === 'image') {
      n = newItem('image', { ...base, w: Math.min(fm.cols, 4), h: isPrint ? 4 : 3, fit: 'contain', src: '' });
      if (!(await pickImage(n, true))) return;
    } else if (v.kind === 'rect') n = newItem('rect', { ...base, h: 4, vs: { ...emptyStyle(), color: '#888888' } });
    else if (v.kind === 'line') n = newItem('line', { ...base, h: 1 });
    else if (v.kind === 'pagebreak') n = newItem('pagebreak', { ...base, h: 1 });
    else if (v.kind === 'chart') {
      const pick = await sheet('Graficul', t.charts.map(c => ({ label: c.name, icon: 'chart', value: c })));
      if (!pick) return;
      n = newItem('chart', { ...base, chartId: pick.value.id, h: isPrint ? 15 : 10 });
    } else if (v.kind === 'newchart') {
      // graficul propus după câmp (ca „Grafic din lista afișată”), salvat odată cu macheta
      const CS = await import('./chartscreen.js'), C = await import('./charts.js');
      const pick = await sheet('Grafic nou – după câmpul', CS.groupFields(t).map(f => ({ label: f.name, icon: 'chart', value: f })));
      if (!pick) return;
      const c = C.putChart(t, { ...CS.suggest(t, pick.value), source: { kind: 'table' } });
      n = newItem('chart', { ...base, chartId: c.id, h: isPrint ? 15 : 10 });
    } else if (v.kind === 'subform') {
      n = newItem('subform', { ...base, h: isPrint ? 10 : 8, showLabel: true });
      if (!(await subformWizard(n, to, true))) return;
    }
    to.s.items.push(n);
    if (!to.s.visible) to.s.visible = true;
    collapsed.delete(to.key);
    sel = [n.id];
    propTab = v.kind === 'calc' ? 'data' : 'format';
    changed();
    wrap.querySelector('.fe-item.sel')?.scrollIntoView?.({ block: 'nearest' });
  }

  function pickImage(it, isNew = false) {
    return new Promise(resolve => {
      const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
      inp.addEventListener('change', async () => {
        const file = inp.files?.[0];
        inp.remove();
        if (!file) return resolve(false);
        try {
          const d = await logoData(file);
          it.src = d.src;
          // înălțimea casetei după proporțiile imaginii (rânduri de grilă)
          const g = geom();
          it.h = Math.max(1, snapV((it.w * g.cw * d.ih / d.iw) / g.rh));
          if (!isNew) changed();
          resolve(true);
        } catch { toast('Imaginea nu se poate citi', 'err'); resolve(false); }
      });
      document.body.append(inp);
      inp.click();
    });
  }

  // Expertul subformularului: 1) tabelul și macheta; 2) perechile de câmpuri; 3) mărimea.
  async function subformWizard(it, x, isNew = false) {
    const all = await allTables();
    const colName = tt => all.find(a => a.c.id === tt.colectieId)?.c.name || '';
    let ct;
    if (isNew || !it.ref) {
      const tab = await sheet('Pasul 1 din 3 · Tabelul', all.flatMap(({ tabs }) => tabs.map(tt => ({
        label: tableLabel(tt, t.colectieId, all), sub: tt.parentTid === t.id ? 'subtabelul acestui tabel (legat automat)' : `${(tt.forms || []).length} machete`, icon: 'table', value: tt,
      }))).sort((a, b) => (b.value.parentTid === t.id) - (a.value.parentTid === t.id) || (b.value.colectieId === t.colectieId) - (a.value.colectieId === t.colectieId)));
      if (!tab) return false;
      ct = normTable(tab.value);
      const tables = all.flatMap(a => a.tabs).map(tt => (tt.id === t.id ? { ...tt, forms: (t.forms || []).map(f => (f.id === fm.id ? fm : f)) } : tt));
      const getForm = formGetter(tables);
      const pf = await sheet('Pasul 1 din 3 · Macheta', [
        { label: 'Automat (câmpurile tabelului, ca listă)', icon: 'table', value: { auto: true } },
        ...(ct.forms || []).map(f => {
          const bad = nestProblem(getForm, { tid: t.id, formId: fm.id }, { tid: ct.id, formId: f.id });
          return { label: f.name, sub: bad || (isReport(f) ? 'raport' : 'formular'), icon: isReport(f) ? 'report' : 'form', value: bad ? { bad } : { f } };
        }),
      ]);
      if (!pf) return false;
      if (pf.value.bad) { toast(pf.value.bad, 'err'); return false; }
      const form = pf.value.f || null;
      it.ref = { cid: ct.colectieId, tid: ct.id, formId: form?.id || '', names: { col: colName(ct), tab: ct.name, form: form?.name || '' } };
      it.text = it.text || ct.name;
    } else {
      const r = await resolveSubform(it.ref, all);
      if (!r) { toast('Tabelul subformularului nu mai există', 'err'); return false; }
      ct = normTable(r.t);
    }
    // pasul 2: legătura (subtabelul acestui tabel: automat, prin pid)
    let links;
    if (ct.parentTid === t.id && (isNew || it.links === 'pid')) links = 'pid';
    else {
      const start0 = Array.isArray(it.links) && it.links.length ? structuredClone(it.links) : suggestLinks(t, ct);
      links = await linksDialog(ct, start0 === 'pid' || !start0.length ? [{ m: '', c: '' }] : start0);
      if (!links) return false;
    }
    it.links = links;
    fillSubformNames(it, t, ct, colName(ct));
    // pasul 3: mărimea
    if (isNew) {
      const sz = await sheet('Pasul 3 din 3 · Mărimea', [
        { label: 'Mică', sub: 'câteva rânduri', value: 6 },
        { label: 'Medie', value: 10 },
        { label: 'Mare', value: isPrint ? 20 : 16 },
      ]);
      if (!sz) return false;
      it.h = sz.value;
    } else changed();
    loadSubNames();
    return true;
  }
  async function linksDialog(ct, links) {
    const pairs = links.map(p => ({ ...p }));
    const msg = h('div', { class: 'fx-msg' });
    const list = h('div', { class: 'stack' });
    const usable = tt => tt.fields.filter(f => linkKind(f));
    let bad = [];
    const check = () => {
      bad = checkLinks(t, ct, pairs);
      msg.className = 'fx-msg ' + (bad.length ? 'err' : 'ok');
      msg.replaceChildren(icon(bad.length ? 'warn' : 'check'), h('span', {}, bad.length ? bad.join(' · ') : 'Legătura e bună'));
    };
    const redrawL = () => {
      list.replaceChildren(...[...pairs.map((p, i) => h('div', { class: 'fe-row fe-pair' },
        h('select', { 'aria-label': `Câmpul din ${t.name}`, onchange: e => { p.m = e.target.value; p.mn = ''; check(); } },
          h('option', { value: '' }, `${t.name}…`), usable(t).map(f => h('option', { value: f.id, selected: f.id === p.m }, f.name))),
        h('span', {}, '='),
        h('select', { 'aria-label': `Câmpul din ${ct.name}`, onchange: e => { p.c = e.target.value; p.cn = ''; check(); } },
          h('option', { value: '' }, `${ct.name}…`), usable(ct).map(f => h('option', { value: f.id, selected: f.id === p.c }, f.name))),
        pairs.length > 1 ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Scoate perechea', onclick: () => { pairs.splice(i, 1); redrawL(); } }, icon('x')) : null)),
      pairs.length < MAX_PAIRS ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { pairs.push({ m: '', c: '' }); redrawL(); } }, icon('plus'), 'Încă o pereche') : null].filter(Boolean));
      check();
    };
    redrawL();
    const ok = await modal({
      title: 'Pasul 2 din 3 · Legătura',
      help: `Înregistrările din „${ct.name}” se arată pentru înregistrarea din „${t.name}” când valorile sunt egale (fără majuscule și diacritice). Între 1 și ${MAX_PAIRS} perechi.`,
      body: h('div', { class: 'stack' }, list, msg),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Mai departe', value: true, cls: 'primary', check: () => { check(); if (bad.length) toast(bad[0], 'err'); return !bad.length; } }],
    });
    return ok ? pairs : null;
  }
  async function loadSubNames() {
    for (const k of Object.keys(subNames)) delete subNames[k];
    const subs = allItems().filter(i => i.kind === 'subform' && i.ref);
    if (!subs.length) return;
    const all = await allTables();
    for (const it of subs) {
      const r = await resolveSubform(it.ref, all);
      const names = r?.fm ? sectionList(migrateForm(r.fm)).flatMap(x => x.s.items).map(i => i.name).filter(Boolean) : [];
      subNames[it.name || it.text || it.ref.names?.tab || ''] = names;
    }
  }

  async function regenerate() {
    const it = await sheet('Generează automat (Detaliul)', LAYOUTS.map(([v, l]) => ({ label: l, icon: v === 2 ? 'grid' : 'form', value: v })));
    if (!it) return;
    if (fm.items.length && !(await confirmBox('Detaliul machetei se înlocuiește (poți reveni cu Anulează). Continui?', 'Generează'))) return;
    fm.items.splice(0, fm.items.length, ...generate(t, it.value, fm.cols, t.fields, 0, isPrint ? printH : fieldH));
    sel = [];
    changed();
  }

  // Proprietățile raportului (R6.1): sursa, antetul / subsolul de pagină, parametrii la deschidere.
  async function reportDialog() {
    let kind = fm.source?.kind || 'table', sid = fm.source?.sid || '', pageHF = fm.pageHF || 'all';
    const params = structuredClone(fm.params || []);
    const sels = t.selections || [];
    const pbox = h('div', { class: 'stack' });
    const usable = t.fields.filter(f => !['photo', 'signature', 'password', 'subtable', 'gps'].includes(f.type));
    const drawParams = () => pbox.replaceChildren(...params.map((p, i) => h('div', { class: 'fe-row fe-param' },
      h('select', { 'aria-label': 'Câmpul parametrului', onchange: e => { p.fid = e.target.value; p.kind = paramKind(t.fields.find(f => f.id === p.fid)); drawParams(); } },
        usable.map(f => h('option', { value: f.id, selected: f.id === p.fid }, f.name))),
      h('input', { type: 'text', value: p.prompt, 'aria-label': 'Întrebarea', placeholder: 'Întrebarea', oninput: e => { p.prompt = e.target.value; } }),
      h('span', { class: 'muted small' }, p.kind === 'range' ? 'interval' : 'valoare'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Scoate parametrul', onclick: () => { params.splice(i, 1); drawParams(); } }, icon('x')))),
      params.length < 3 && usable.length ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => {
        const f = usable.find(x => ['date', 'datetime'].includes(x.type)) || usable[0];
        params.push({ id: uid(), fid: f.id, kind: paramKind(f), prompt: paramKind(f) === 'range' ? `Între ${f.name.toLowerCase()}…` : `${f.name}…` });
        drawParams();
      } }, icon('plus'), 'Adaugă un parametru') : null);
    drawParams();
    const selSel = h('select', { 'aria-label': 'Selecția', hidden: kind !== 'selection', onchange: e => { sid = e.target.value; } },
      sels.map(x => h('option', { value: x.id, selected: x.id === sid }, x.name)));
    const ok = await modal({
      title: 'Raportul',
      help: '„O fișă pe înregistrare” tipărește raportul separat pentru fiecare înregistrare (din formular: „Fișă PDF”). Celelalte surse dau un singur raport, din listă: ⋮ → „Rapoarte…”.',
      body: h('div', { class: 'stack' },
        fieldRow('Sursa', h('select', { 'aria-label': 'Sursa', onchange: e => { kind = e.target.value; selSel.hidden = kind !== 'selection'; if (kind === 'selection' && !sid) sid = sels[0]?.id || ''; } },
          SOURCE_KINDS.filter(([k]) => k !== 'selection' || sels.length).map(([k, l]) => h('option', { value: k, selected: k === kind }, l))), selSel),
        fieldRow('Antetul și subsolul paginii', h('select', { 'aria-label': 'Antetul și subsolul paginii', onchange: e => { pageHF = e.target.value; } },
          PAGE_HF.map(k => h('option', { value: k, selected: k === pageHF }, { all: 'Pe toate paginile', notRH: 'Nu pe pagina cu Antetul raportului', notRF: 'Nu pe pagina cu Subsolul raportului', notBoth: 'Nu pe paginile cu Antetul / Subsolul raportului' }[k])))),
        helpTitle('h3', { class: 'fe-h3' }, 'Parametri la deschidere', 'La deschidere se cer valorile (ex. „Între datele…”, „Categoria…”); gol = toate. În expresii, răspunsul e [Întrebarea].'),
        pbox),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Aplică', value: true, cls: 'primary' }],
    });
    if (!ok) return;
    fm.source = { kind, sid: kind === 'selection' ? sid : '' };
    fm.pageHF = pageHF;
    fm.params = params.filter(p => p.fid);
    changed();
  }

  // Sortare și grupare (R7): modificările se aplică pe loc (cu Anulează / Refă); secțiunile grupelor apar în editor.
  async function groupSort() {
    await groupSortPanel(fm, { t, changed });
    sel = sel.filter(id => locate(id));
    draw();
  }

  async function labelsSetup() {
    const { labelsDialog } = await import('./labels.js');
    const l = await labelsDialog(fm.labels);
    if (!l) return;
    fm.labels = l;
    changed();
  }

  async function gridDialog() {
    let cols = fm.cols, rowH = fm.rowH, snap = fm.snap, page = fm.page, view = fm.view;
    // marginile pe laturi: raport în mm (implicit 12), formular în px (implicit 0)
    const mg = marginsOf(fm, isPrint ? 12 : 0), mMax = isPrint ? MAX_MARGIN : 80;
    const sides = [['t', 'Sus'], ['b', 'Jos'], ['l', 'Stânga'], ['r', 'Dreapta']];
    const mInputs = sides.map(([k, l]) => h('label', { class: 'fe-mg' }, h('span', { class: 'small muted' }, l), h('input', {
      type: 'number', min: 0, max: mMax, step: isPrint ? 0.5 : 1, inputmode: 'decimal', value: mg[k], 'aria-label': `Marginea de ${l.toLowerCase()}`,
      onchange: e => { mg[k] = Math.max(0, Math.min(mMax, parseFloat(String(e.target.value).replace(',', '.')) || 0)); e.target.value = mg[k]; },
    })));
    const sameAll = h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { for (const [k] of sides) mg[k] = mg.t; mInputs.forEach(l => { l.querySelector('input').value = mg.t; }); } }, 'La fel pe toate (ca sus)');
    const ok = await modal({
      title: isPrint ? 'Pagina și grila' : 'Vizualizarea și grila',
      help: 'La schimbarea numărului de coloane, elementele își păstrează proporțiile.',
      body: h('div', { class: 'stack' },
        !isPrint ? fieldRow('Vizualizarea', h('select', { onchange: e => { view = e.target.value; } },
          [['single', 'O înregistrare pe ecran'], ['continuous', 'Formular continuu (Detaliul se repetă în listă)']].map(([k, l]) => h('option', { value: k, selected: k === view }, l)))) : null,
        isPrint ? fieldRow('Pagina', h('select', { onchange: e => { page = e.target.value; } }, [...Object.entries(PAGES).map(([k, v]) => h('option', { value: k, selected: k === page }, v[2])), h('option', { value: 'labels', selected: page === 'labels' }, 'Etichete pe coală A4')])) : null,
        fieldRow(isPrint ? 'Marginile paginii (mm)' : 'Marginile formularului (px)', h('div', { class: 'fe-margins' }, ...mInputs), sameAll),
        fieldRow('Coloane', h('select', { onchange: e => { cols = +e.target.value; } }, [4, 6, 8, 12, 16, 24].map(c => h('option', { value: c, selected: c === cols }, String(c))))),
        fieldRow('Înălțimea unui rând', h('select', { onchange: e => { rowH = +e.target.value; } }, (isPrint ? ROW_MM : STEPS).map(c => h('option', { value: c, selected: c === rowH }, c + (isPrint ? ' mm' : ' px'))))),
        h('label', { class: 'checkrow' }, switchEl(snap, v => { snap = v; }), h('span', {}, 'Aliniere la grilă (altfel pe sfert de celulă)'))),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Aplică', value: true, cls: 'primary' }],
    });
    if (!ok) return;
    const items = allItems();
    if (cols !== fm.cols) {
      const k = cols / fm.cols, q = v => Math.round(v * k * 4) / 4;
      for (const it of items) { it.x = q(it.x); it.w = Math.max(0.25, Math.min(cols - it.x, q(it.w))); }
    }
    if (rowH !== fm.rowH) {
      const k = fm.rowH / rowH, q = v => Math.round(v * k * 4) / 4;
      for (const it of items) { it.y = q(it.y); it.h = Math.max(0.25, q(it.h)); }
      for (const x of secs()) if (x.s.h != null) x.s.h = q(x.s.h);
    }
    const margins = sides.every(([k]) => mg[k] === mg.t) ? mg.t : { t: mg.t, r: mg.r, b: mg.b, l: mg.l };
    Object.assign(fm, { cols, rowH, snap, margins }, isPrint ? { page } : { view });
    if (page === 'labels' && !fm.labels) fm.labels = { preset: '3x7', pad: 2, order: 'rows', copies: 1 };
    if (snap) for (const it of items) { for (const k of ['x', 'y']) it[k] = Math.round(it[k]); for (const k of ['w', 'h']) it[k] = Math.max(1, Math.round(it[k])); it.w = Math.min(it.w, cols - it.x); }
    changed();
  }

  async function save() {
    fm.known = t.fields.map(f => f.id);
    const i = t.forms.findIndex(x => x.id === fm.id);
    if (i < 0) return toast('Formularul a fost șters între timp', 'err');
    t.forms[i] = migrateForm(fm); // pe disc: elementele în secțiuni
    await db.saveTabel(t);
    done = true;
    toast(isPrint ? 'Raport salvat' : 'Formular salvat');
    goBack(`#/t/${tid}/design`);
  }

  draw();
  loadSubNames().then(() => { if (sel.length) drawProps(); });
}
