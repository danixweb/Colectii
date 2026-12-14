// Lista de înregistrări (căutare, filtre, sortare, totaluri) și formularul de completare.
import * as db from './db.js';
import { resolveRef, sourceRecords, allTables, tableLabel } from './tableref.js';
import { h, icon, toast, confirmBox, modal, sheet, fab, emptyState, promptBox } from './ui.js';
import { go, replace, goBack, render as rerender, setHashSilently } from './nav.js';
import { state, cache, loadTable, viewState } from './state.js';
import {
  can, show, toRaw, isEmpty, getVal, isMulti, isIncomplete, computeTotals, compareVals, equalVals, parseValue, lookupTexts, groupRows, groupField, recordGroupKey, ftype,
  choiceColor, inkOn,
} from './fields.js';
import { buildInput } from './inputs.js';
import { norm, uid, todayISO, nowTime } from './format.js';
import { notFound } from './design.js';
import * as ex from './export.js';
import { cardLayout, renderCardRows, renderTotals as renderTotalRows, isCheckbox, checkMark } from './layout.js';
import { recordColors } from './rules.js';
import { listRelated } from './related.js';
import { importIntoTable } from './csv.js';
import { computeView as view, tabField } from './rows.js';
import { imageRefs, urlOf, persistImages, cleanupImages } from './media.js';
import { encryptPending, rowsForExport } from './crypto.js';
import { loadSubs, subFields, subform, linkValues, syncLinks, recHash } from './subtable.js';
import { loadExt, chartExtIds } from './chartfields.js';
import { chosenForm, chooseForm, layoutForm, screenForms, normForm, recordGrid, sectionEl, staticItem, fillCalcs, fieldDisplay } from './formview.js';
import { linkedSubform, relinkChildren, orphanNote, subName } from './subformview.js';
import { evalExpr } from './expr.js';
import { isReport } from './sections.js';
import { fromView, fromIds, putSelection, dropSelection } from './selections.js';
import { trashRecords, undoTrash } from './trash.js';

// Textul adăugat la confirmarea ștergerii: câte înregistrări din subtabele se șterg odată cu ele.
// Mesaj după ștergere (înregistrările au ajuns în coșul de gunoi), cu „Anulează” 10 s: înregistrările
// (cu subtabelele și imaginile lor) revin imediat.
function undoToast(msg, snap, after) {
  toast(msg, '', {
    label: 'Anulează',
    run: async () => {
      await undoTrash(snap);
      toast('Ștergerea a fost anulată');
      after?.();
    },
  });
}

async function subNote(ids) {
  const n = await db.countChildren(ids);
  return n ? ` Se ${n === 1 ? 'șterge și o înregistrare' : `șterg și ${n} înregistrări`} din subtabele.` : '';
}

// ================= Filtre și sortare =================
const OPS_TEXT = [['contains', 'conține'], ['eq', 'este egal cu'], ['empty', 'este gol'], ['notempty', 'nu este gol']];
const OPS_NUM = [['eq', '='], ['gte', '≥ (cel puțin)'], ['lte', '≤ (cel mult)'], ['between', 'între'], ['empty', 'este gol'], ['notempty', 'nu este gol']];
const OPS_BOOL = [['true', 'Da'], ['false', 'Nu']];
const OPS_MEDIA = [['notempty', 'există'], ['empty', 'lipsește']];
const NO_VALUE = ['empty', 'notempty', 'true', 'false'];

function opsFor(f) {
  const T = ftype(f);
  if (T === 'bool') return OPS_BOOL;
  if (['photo', 'signature', 'password'].includes(T)) return OPS_MEDIA;
  if (['int', 'decimal', 'currency', 'autonumber', 'formula', 'date', 'time', 'datetime'].includes(T)) return OPS_NUM;
  return OPS_TEXT;
}

// Rândurile listei, în ordinea afișată (căutare → filtre → tab → sortare → grupare; vezi rows.js).
export const computeView = (t, recs, vs) => view(t, recs, vs, { findField: id => findSortField(t, id) });
export const computeRows = (t, recs, vs) => computeView(t, recs, vs).rows;
const reportCount = t => (t.forms || []).filter(isReport).length;

function filterLabel(t, fl) {
  const f = t.fields.find(x => x.id === fl.fid);
  if (!f) return '?';
  const op = opsFor(f).find(o => o[0] === fl.op)?.[1] || fl.op;
  if (fl.op === 'true' || fl.op === 'false') return `${f.name}: ${op}`;
  if (NO_VALUE.includes(fl.op)) return `${f.name} ${op}`;
  const vf = filterField(f, fl.op);
  if (fl.op === 'between') return `${f.name} între ${show(vf, fl.a) || '…'} și ${show(vf, fl.b) || '…'}`;
  return `${f.name} ${op} ${show(vf, fl.a)}`;
}

// Câmpul folosit pentru a introduce valoarea filtrului.
function filterField(f, op) {
  let type = ftype(f);
  if (['formula', 'autonumber'].includes(type)) type = 'decimal';
  if (['textarea', 'gps', 'email', 'url'].includes(type)) type = 'text';
  const list = f.list?.on && op === 'eq' ? { ...f.list, multi: false, allowNew: false } : { on: false };
  return { ...f, type, list, required: false, readOnly: false, def: { mode: 'none' }, prefix: '', suffix: '' };
}

async function filterDialog(t, existing) {
  let fid = existing?.fid || t.fields[0].id;
  let op = existing?.op || null;
  let ca = null, cb = null;
  const box = h('div', { class: 'stack' });
  const draw = () => {
    const f = t.fields.find(x => x.id === fid);
    const ops = opsFor(f);
    if (!ops.some(o => o[0] === op)) op = ops[0][0];
    const fsel = h('select', { onchange: e => { fid = e.target.value; op = null; draw(); } },
      t.fields.map(x => h('option', { value: x.id, selected: x.id === fid }, x.name)));
    const osel = h('select', { onchange: e => { op = e.target.value; draw(); } },
      ops.map(([k, l]) => h('option', { value: k, selected: k === op }, l)));
    box.replaceChildren(h('label', { class: 'flabel' }, 'Câmp'), fsel, h('label', { class: 'flabel' }, 'Condiție'), osel);
    ca = cb = null;
    if (!NO_VALUE.includes(op)) {
      const vf = filterField(f, op);
      const keep = existing && existing.fid === fid && existing.op === op;
      ca = buildInput(vf, keep ? existing.a : null, {});
      box.append(h('label', { class: 'flabel' }, op === 'between' ? 'De la' : 'Valoare'), ca.el);
      if (op === 'between') {
        cb = buildInput(vf, keep ? existing.b : null, {});
        box.append(h('label', { class: 'flabel' }, 'Până la'), cb.el);
      }
    }
  };
  draw();
  let result = null;
  const ok = await modal({
    title: existing ? 'Modifică filtrul' : 'Filtru nou',
    body: box,
    buttons: [
      { label: 'Renunță', value: false, cls: 'ghost' },
      {
        label: 'Aplică', cls: 'primary', value: true,
        check: () => {
          const a = ca ? ca.get() : { value: null };
          const b = cb ? cb.get() : { value: null };
          if (a.error || b.error) { toast(a.error || b.error, 'err'); return false; }
          if (ca && op !== 'between' && isEmpty(a.value)) { toast('Introdu o valoare', 'err'); return false; }
          result = { fid, op, a: a.value, b: b.value };
          return true;
        },
      },
    ],
  });
  return ok ? result : null;
}

const DATE_TYPES = ['date', 'datetime'];
// Valorile asociate afișate în listă (câmpuri virtuale din tabelele sursă), încărcate de ecranul listei:
// se poate sorta și după ele.
const REL = new WeakMap();
const findSortField = (t, id) => t.fields.find(x => x.id === id) || (REL.get(t) || []).find(x => x.id === id);
const sortLabel = (f, s) => `${f.name}${s.md ? ' (lună, zi)' : ''}`;

// Criteriile de sortare folosite recent (per tabel, păstrate pe telefon): apar primele în meniu.
const RECENT_MAX = 5;
const recentKey = tid => 'colectii.sortRecent.' + tid;
function recentSorts(tid) {
  try { const a = JSON.parse(localStorage.getItem(recentKey(tid)) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch { return []; }
}
function forgetSort(tid, key) {
  try { localStorage.setItem(recentKey(tid), JSON.stringify(recentSorts(tid).filter(x => x !== key))); } catch { /* ignorat */ }
}
function rememberSort(tid, key) {
  const a = [key, ...recentSorts(tid).filter(x => x !== key)].slice(0, RECENT_MAX);
  try { localStorage.setItem(recentKey(tid), JSON.stringify(a)); } catch { /* spațiu plin: nu contează */ }
}

function sortSheet(t, vs, after) {
  const items = [];
  const item = (key, label, on, apply) => items.push({ key, label, on, run: () => { apply(); rememberSort(t.id, key); after(); } });
  item('_new', 'Cele mai noi primele', !vs.sort, () => { vs.sort = null; });
  item('_seq', 'Ordinea adăugării', vs.sort?.fid === '_seq', () => { vs.sort = { fid: '_seq', dir: 1 }; });
  const add = f => {
    const variants = DATE_TYPES.includes(ftype(f)) ? [false, true] : [false];
    for (const md of variants) {
      const on = vs.sort?.fid === f.id && !!vs.sort.md === md;
      item(f.id + (md ? ':md' : ''),
        (md ? `${f.name} – după lună și zi` : f.name) + (on ? (vs.sort.dir > 0 ? '  ↑ crescător' : '  ↓ descrescător') : ''), on,
        () => { vs.sort = { fid: f.id, dir: on ? -vs.sort.dir : 1, ...(md ? { md: true } : {}) }; });
    }
  };
  for (const f of t.fields) {
    if (['photo', 'signature', 'password'].includes(f.type)) continue;
    add(f);
    for (const vf of (REL.get(t) || []).filter(x => x.rel.fid === f.id)) add(vf); // asociatele, după câmpul lor
  }
  // primele: cele folosite recent (cel mai recent sus), marcate cu ceas, cu × pentru scoaterea din favorite;
  // apoi restul, în ordinea obișnuită
  const recent = recentSorts(t.id).map(k => items.find(x => x.key === k)).filter(Boolean);
  recent.forEach(x => {
    x.icon = 'clock';
    x.aside = { icon: 'x', label: `Scoate „${x.label.trim()}” din favorite`, run: () => { forgetSort(t.id, x.key); return sortSheet(t, vs, after); } };
  });
  return sheet('Sortează după', [...recent, ...items.filter(x => !recent.includes(x))]);
}

// Alegerea formularului: Automat + formularele create pentru tabel. -> { value: id ('' = automat) } sau null
function formSheet(t, cur) {
  return sheet('Deschide cu…', [
    { label: 'Automat (câmpurile unul sub altul)', icon: 'form', value: '', on: !cur },
    ...screenForms(t).map(x => ({ label: x.name + (t.defForm === x.id ? ' (implicit)' : ''), icon: 'form', value: x.id, on: x.id === cur })),
  ]);
}

// ================= Lista de înregistrări =================
export async function screenLista(ctx, el, tid) {
  const t = await loadTable(tid);
  if (!t) return notFound(ctx, el);
  await loadSubs(t, cache); // valorile câmpurilor Subtabel (numărul înregistrărilor) și formulele cu ele
  // lista unui subtabel arată înregistrările tuturor master-elor; se adaugă din formularul master-ului
  const isSub = !!t.parentTid;
  state.openForm = null; // formularul impus de un subformular nu mai contează după ieșirea în listă
  ctx.setTitle(t.name);
  ctx.back = isSub ? '#/t/' + t.parentTid : '#/c/' + t.colectieId;
  const design = () => go(`#/t/${tid}/design`);

  if (!t.fields.length) {
    ctx.setActions([{ icon: 'design', label: 'Design', run: design }]);
    el.append(emptyState('Tabelul nu are câmpuri', 'Definește mai întâi structura tabelului.'),
      h('div', { class: 'center' }, h('button', { type: 'button', class: 'btn primary', onclick: design }, icon('design'), 'Deschide designul')));
    return;
  }

  const vs = viewState(tid);
  const searchInp = h('input', { type: 'search', placeholder: 'Caută în toate câmpurile…', value: vs.q, enterkeyhint: 'search' });
  const searchBar = h('div', { class: 'searchbar', hidden: !vs.q && !vs.searchOpen }, icon('search'), searchInp,
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Închide căutarea', onclick: () => { vs.q = ''; vs.searchOpen = false; searchInp.value = ''; searchBar.hidden = true; refresh(); } }, icon('x')));
  let deb;
  searchInp.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { vs.q = searchInp.value; refresh(); }, 200); });

  const tabsEl = h('div', { class: 'tabbar', role: 'tablist', hidden: true });
  const chips = h('div', { class: 'chips' });
  const countEl = h('div', { class: 'count muted small' });
  const listEl = h('div', { class: 'rlist' });
  const foot = h('div', { class: 'totals', hidden: true });
  // formularul continuu ales la „Deschide cu…”: Antetul o dată, Detaliul pentru fiecare înregistrare, Subsolul o dată
  const cont = (() => { const f = chosenForm(t); return f?.view === 'continuous' ? f : null; })();
  const contHead = h('div', { class: 'cf-head' }), contFoot = h('div', { class: 'cf-foot' });
  if (cont) listEl.classList.add('cform');
  function renderCont(rows) {
    if (!cont) return;
    const cellFor = it => (it.kind === 'field' || it.kind === 'check' ? (rows[0] ? fieldDisplay(it, t, rows[0]) : null) : staticItem(it));
    const sh = sectionEl(cont, 'header', cellFor), sf = sectionEl(cont, 'footer', cellFor);
    const ctxFor = () => ({ t, rec: rows[0] || null, rows, count: rows.length });
    for (const x of [sh, sf]) if (x) fillCalcs(x, ctxFor);
    contHead.replaceChildren(...(sh ? [sh] : []));
    contFoot.replaceChildren(...(sf ? [sf] : []));
  }
  const tf = tabField(t);
  // valoarea tabului activ se completează la înregistrarea nouă (ca + de pe bara unui grup)
  const tabPreset = () => {
    const tb = tf && vs.tab ? lastTabs?.find(x => x.key === vs.tab) : null;
    return tb ? { [tf.id]: isMulti(tf) ? [structuredClone(tb.value)] : structuredClone(tb.value) } : null;
  };
  const fabEl = fab(() => {
    if (isSub) return toast('Înregistrările subtabelului se adaugă din formularul înregistrării master', 'err');
    state.preset = tabPreset(); go(`#/t/${tid}/r/new`);
  }, 'plus', 'Înregistrare nouă');
  el.append(searchBar, tabsEl, chips, countEl, contHead, listEl, contFoot, foot, fabEl);
  let lastTabs = null;

  const addFilter = async () => { const r = await filterDialog(t); if (r) { vs.filters.push(r); refresh(); } };
  // ce se exportă: lista așa cum se vede (căutare + filtre + sortare) sau, în modul selecție, doar cele bifate
  const current = () => computeRows(t, cache.records, vs);
  const tabName = () => { const tb = tf && vs.tab != null ? lastTabs?.find(x => x.key === vs.tab) : null; return tb ? `${tf.name}: ${tb.label || '(fără valoare)'}` : null; };
  const desc = () => [vs.ids ? `selecția „${vs.fixedName || ''}”` : null, tabName(), vs.q.trim() ? `căutare „${vs.q.trim()}”` : null, ...vs.filters.map(fl => filterLabel(t, fl))].filter(Boolean).join('; ');
  // exporturile: parolele rămân „•••••”, sau – la cerere, cu colecția deblocată – apar decriptate
  const askPw = () => confirmBox('Tabelul are câmpuri Parolă. Le incluzi decriptate (în clar) în ce exporți? Altfel apar ca „•••••”.', 'Include parolele');
  const needRows = fn => async () => { const rows = current(); if (!rows.length) return toast('Lista este goală'); return fn(await rowsForExport(t, rows, askPw)); };
  const filtered = () => (vs.ids || vs.filters.length || vs.q.trim() || (tf && vs.tab != null) ? ' (lista filtrată)' : '');

  // ---- Selecție: înregistrările bifate se partajează / tipăresc / exportă / șterg
  let sel = null; // Set cu id-urile bifate; null = mod normal
  let pressEnd = 0;
  const selRows = () => current().filter(r => sel.has(r.id));
  const needSel = fn => () => { const rows = selRows(); if (!rows.length) return toast('Selectează cel puțin o înregistrare'); return fn(rows); };
  const needSelX = fn => needSel(async rows => fn(await rowsForExport(t, rows, askPw))); // export din selecție
  const selDesc = () => 'selecție';

  function normalActions() {
    ctx.setTitle(t.name);
    ctx.setActions([
      { icon: 'search', label: 'Caută', run: () => { vs.searchOpen = true; searchBar.hidden = false; searchInp.focus(); } },
      { icon: 'filter', label: 'Filtru', run: addFilter },
      { icon: 'sort', label: 'Sortare', run: () => sortSheet(t, vs, refresh) },
      {
        icon: 'more', label: 'Meniu', run: () => sheet(t.name, [
          { label: 'Selectează înregistrări (partajare, tipărire)…', icon: 'check', run: () => enterSel() },
          { label: 'Selecții salvate…' + ((t.selections || []).length ? ` (${t.selections.length})` : ''), icon: 'filter', run: selectionsSheet },
          { label: 'Grafice…' + ((t.charts || []).length ? ` (${t.charts.length})` : ''), icon: 'chart', run: () => go(`#/t/${tid}/grafice`) },
          { label: 'Grafic din lista afișată…' + filtered(), icon: 'chart', run: async () => (await import('./chartscreen.js')).quickChart(t) },
          { label: 'Rapoarte…' + (reportCount(t) ? ` (${reportCount(t)})` : ''), icon: 'report', run: async () => (await import('./reportui.js')).reportsMenu(t, { recs: cache.records, viewRows: current() }) },
          // rapoartele fixate în meniu (din previzualizare: ⋮ → „Fixează în meniul listei”)
          ...(t.forms || []).filter(f => isReport(f) && f.pinned).map(f => ({ label: f.name, sub: 'Raport fixat', icon: 'pin', run: async () => (await import('./reportui.js')).runReport(t, f, { recs: cache.records, viewRows: current() }) })),
          { label: 'Partajează ca text (WhatsApp)' + filtered(), icon: 'share', run: needRows(rows => ex.shareList(t, rows, desc())) },
          { label: 'Export Excel (.xlsx)' + filtered(), icon: 'download', run: needRows(rows => ex.exportXlsx(t, rows)) },
          { label: 'Export CSV' + filtered(), icon: 'download', run: needRows(rows => ex.exportCsv(t, rows)) },
          { label: 'Export PDF' + filtered(), icon: 'save', run: needRows(rows => ex.exportPdf(t, rows, desc())) },
          { label: 'Tipărește' + filtered(), icon: 'save', run: needRows(rows => ex.printList(t, rows, desc())) },
          { label: 'Fișe PDF (o fișă pe înregistrare)' + filtered(), icon: 'save', run: needRows(rows => ex.exportSheets(t, rows)) },
          { label: 'Importă CSV în acest tabel…', icon: 'upload', run: async () => { if (await importIntoTable(t, cache.records)) rerender(); } },
          screenForms(t).length ? {
            label: `Deschide cu… (${chosenForm(t)?.name || 'Automat'})`, icon: 'form',
            run: async () => { const it = await formSheet(t, chosenForm(t)?.id || ''); if (it) { chooseForm(tid, it.value); toast(`Înregistrările se deschid cu „${it.value ? screenForms(t).find(x => x.id === it.value).name : 'Automat'}”`); } },
          } : null,
          { label: 'Design tabel', icon: 'design', run: design },
          vs.filters.length || vs.q || vs.ids ? { label: 'Șterge filtrele și căutarea', icon: 'x', run: () => { vs.filters = []; vs.q = ''; vs.ids = null; vs.fixedName = ''; searchInp.value = ''; searchBar.hidden = true; refresh(); } } : null,
        ]),
      },
    ]);
  }

  function selActions() {
    const n = sel.size;
    ctx.setTitle(n === 1 ? '1 selectată' : `${n} selectate`);
    ctx.setActions([
      { icon: 'check', label: 'Selectează tot / nimic', run: toggleAll },
      { icon: 'share', label: 'Partajează selecția', run: needSelX(rows => ex.shareList(t, rows, selDesc())) },
      {
        icon: 'more', label: 'Meniu selecție', run: () => sheet(n === 1 ? '1 înregistrare selectată' : `${n} înregistrări selectate`, [
          { label: 'Partajează ca text (WhatsApp)', icon: 'share', run: needSelX(rows => ex.shareList(t, rows, selDesc())) },
          { label: 'Export PDF', icon: 'save', run: needSelX(rows => ex.exportPdf(t, rows, selDesc())) },
          { label: 'Tipărește', icon: 'save', run: needSelX(rows => ex.printList(t, rows, selDesc())) },
          { label: 'Fișe PDF (o fișă pe înregistrare)', icon: 'save', run: needSelX(rows => ex.exportSheets(t, rows)) },
          { label: 'Export Excel (.xlsx)', icon: 'download', run: needSelX(rows => ex.exportXlsx(t, rows)) },
          { label: 'Export CSV', icon: 'download', run: needSelX(rows => ex.exportCsv(t, rows)) },
          { label: 'Salvează ca selecție…', icon: 'save', run: needSel(saveFixed) },
          { label: allSelected() ? 'Deselectează tot' : 'Selectează tot', icon: 'check', run: toggleAll },
          { label: 'Șterge înregistrările selectate', icon: 'trash', danger: true, run: needSel(deleteSel) },
          { label: 'Ieși din selecție', icon: 'x', run: exitSel },
        ]),
      },
    ]);
  }

  const allSelected = () => { const rows = current(); return rows.length > 0 && rows.every(r => sel.has(r.id)); };
  // redesenează cardurile deja afișate, fără a pierde poziția în listă
  const redrawCards = () => listEl.querySelectorAll('.card.rec, .gbar').forEach(c => c.replaceWith(c._g ? groupBar(c._g, c._closed) : card(c._rec, c._alt)));
  function selChanged() {
    selActions();
    const rows = current();
    countEl.textContent = `${sel.size} selectate din ${rows.length} înregistrări`;
    renderTotals();
  }
  function enterSel(firstId) {
    sel = new Set(firstId ? [firstId] : []);
    fabEl.hidden = true;
    el.classList.add('selecting');
    redrawCards();
    selChanged();
  }
  function exitSel() {
    sel = null;
    fabEl.hidden = false;
    el.classList.remove('selecting');
    normalActions();
    redrawCards();
    const rows = current();
    countEl.textContent = rows.length === cache.records.length ? `${rows.length} înregistrări` : `${rows.length} din ${cache.records.length} înregistrări`;
    renderTotals();
  }
  function toggleAll() {
    if (allSelected()) sel.clear(); else current().forEach(r => sel.add(r.id));
    redrawCards();
    selChanged();
  }
  // după „Anulează”: lista se reîncarcă (dacă e încă pe ecran)
  const reloadList = () => { cache.tid = null; if (el.isConnected) rerender(); };
  async function deleteSel(rows) {
    const note = await subNote(rows.map(r => r.id));
    if (!(await confirmBox(`Ștergi ${rows.length === 1 ? 'înregistrarea selectată' : `cele ${rows.length} înregistrări selectate`}?${note}`, 'Șterge', true))) return;
    const snap = await trashRecords(t, rows.map(r => r.id));
    const ids = new Set(rows.map(r => r.id));
    cache.records = cache.records.filter(r => !ids.has(r.id));
    undoToast(rows.length === 1 ? 'Înregistrare ștearsă' : `${rows.length} înregistrări șterse`, snap, reloadList);
    sel = null; fabEl.hidden = false; el.classList.remove('selecting');
    normalActions();
    refresh();
  }
  // ---- Selecții salvate (selections.js): lista afișată (dinamică) sau înregistrările bifate (fixă)
  const selList = () => (t.selections || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  const selSub = s => {
    if (s.kind === 'fixed') return `${s.ids.length} ${s.ids.length === 1 ? 'înregistrare aleasă' : 'înregistrări alese'}`;
    const tb = s.tab != null && tf ? `${tf.name}: ${lastTabs?.find(x => x.key === s.tab)?.label ?? s.tab}` : null;
    return [tb, s.q ? `căutare „${s.q}”` : null, ...s.filters.map(fl => filterLabel(t, fl))].filter(Boolean).join('; ') || 'toate înregistrările';
  };
  const saveSelections = () => db.saveTabel(t);
  async function askName(title, value) {
    const name = await promptBox(title, value, { placeholder: 'Numele selecției', okLabel: 'Salvează' });
    if (!name) return null;
    const same = (t.selections || []).find(x => x.name.toLowerCase() === name.toLowerCase());
    if (same && !(await confirmBox(`Există deja selecția „${same.name}”. O înlocuiești?`, 'Înlocuiește'))) return null;
    return { name, replaces: same?.id || null };
  }
  async function saveDynamic() {
    const n = await askName('Salvează lista afișată ca selecție', '');
    if (!n) return;
    const s = fromView(vs, n.name);
    if (n.replaces) s.id = n.replaces;
    putSelection(t, s);
    await saveSelections();
    toast(`Selecția „${s.name}” a fost salvată: filtrele, căutarea${tf ? ', tabul' : ''} și sortarea`);
  }
  async function saveFixed(rows) {
    const n = await askName(`Salvează ${rows.length === 1 ? 'înregistrarea aleasă' : `cele ${rows.length} înregistrări alese`}`, '');
    if (!n) return;
    const s = fromIds(rows.map(r => r.id), n.name, vs.sort);
    if (n.replaces) s.id = n.replaces;
    putSelection(t, s);
    await saveSelections();
    toast(`Selecția „${s.name}” a fost salvată (${rows.length} ${rows.length === 1 ? 'înregistrare' : 'înregistrări'})`);
  }
  function applySelection(s) {
    if (sel) exitSel();
    if (s.kind === 'fixed') {
      Object.assign(vs, { q: '', filters: [], tab: null, sort: structuredClone(s.sort), ids: s.ids.slice(), fixedName: s.name });
    } else {
      Object.assign(vs, { q: s.q, filters: structuredClone(s.filters), tab: s.tab, sort: structuredClone(s.sort), ids: null, fixedName: '' });
    }
    searchInp.value = vs.q;
    searchBar.hidden = !vs.q;
    refresh();
    if (s.tab != null && vs.tab == null) toast(`Tabul selecției „${s.name}” nu mai există: se arată toate`, 'err');
    else toast(`Selecția „${s.name}”`);
  }
  function selectionMenu(s) {
    return sheet(s.name, [
      { label: 'Deschide', icon: 'filter', run: () => applySelection(s) },
      s.kind === 'dynamic' ? { label: 'Înlocuiește cu lista afișată acum', icon: 'refresh', run: async () => {
        putSelection(t, { ...fromView(vs, s.name), id: s.id, created: s.created });
        await saveSelections(); toast(`Selecția „${s.name}” a fost actualizată`);
      } } : null,
      { label: 'Redenumește', icon: 'pen', run: async () => {
        const name = await promptBox('Redenumește selecția', s.name, { okLabel: 'Salvează' });
        if (!name) return;
        putSelection(t, { ...s, name }); await saveSelections(); toast('Selecția a fost redenumită');
      } },
      { label: 'Șterge selecția', icon: 'trash', danger: true, run: async () => {
        if (!(await confirmBox(`Ștergi selecția „${s.name}”? Înregistrările nu se șterg.`, 'Șterge', true))) return;
        dropSelection(t, s.id); await saveSelections(); toast('Selecția a fost ștearsă');
      } },
    ]);
  }
  function selectionsSheet() {
    return sheet('Selecții salvate', [
      ...selList().map(s => ({
        label: s.name, sub: selSub(s), icon: s.kind === 'fixed' ? 'check' : 'filter', run: () => applySelection(s),
        aside: { icon: 'more', label: `Opțiuni pentru „${s.name}”`, run: () => selectionMenu(s) },
      })),
      { label: 'Salvează lista afișată ca selecție…', sub: desc() || 'toate înregistrările', icon: 'save', run: saveDynamic },
      { label: 'Alege înregistrările de salvat…', sub: 'bifezi înregistrările, apoi ⋮ → Salvează ca selecție', icon: 'check', run: () => enterSel() },
    ]);
  }

  // Înapoi (bara de sus sau telefonul) iese întâi din selecție
  ctx.canLeave = () => { if (sel) { exitSel(); return false; } return true; };
  normalActions();

  let io = null;
  ctx.destroy = () => io?.disconnect();
  const visible = t.fields.filter(f => f.showInList);
  const photoF = (visible.length ? visible : t.fields.slice(0, 3)).find(f => f.type === 'photo');
  const rel = await listRelated(t); // valori asociate din tabelele sursă: sub câmpul lor sau pe rândul ales în design
  const layout = cardLayout(t, [...rel.values()].flat());
  REL.set(t, [...rel.values()].flat());
  const gf = groupField(t);
  const rowF = t.fields.find(f => f.rulesRow && f.rules?.length) || null;

  // fondul Detaliului în formularul continuu (și culoarea alternativă a rândurilor pare)
  const contBg = alt => { const s = cont?.sections.detail; const c = alt && s?.altBg ? s.altBg : s?.bg; return c ? `background:${c}` : null; };
  // alt = fond alternant (pentru urmărirea ușoară a rândurilor)
  function card(r, alt = false) {
    const refs = photoF && !cont ? imageRefs(r.data[photoF.id]) : [];
    let img = null;
    if (refs.length) {
      img = h('div', { class: 'thumbwrap' }, h('img', { class: 'thumb sm', alt: '', loading: 'lazy' }), refs.length > 1 ? h('span', { class: 'imgn' }, String(refs.length)) : null);
      // prima imagine care există (una lipsă nu lasă miniatura goală)
      (async () => { for (const r of refs) { const u = await urlOf(r); if (u) { img.firstChild.src = u; return; } } img.firstChild.classList.add('missing'); })();
    }
    // câmpurile „editabile în listă”: atingerea valorii deschide editarea doar a acelui câmp
    const onEdit = async f => {
      if (!(await quickEdit(t, r, f))) return;
      // schimbarea câmpului grupat mută înregistrarea în alt grup: lista se reface
      if (f.group || gf?.id === f.id) return refresh();
      el.replaceWith(card(r, alt));
      renderTotals();
    };
    const on = !!sel && sel.has(r.id);
    const rc = rowF ? recordColors(t, r, rowF) : null; // culoarea pe toată înregistrarea
    const el = h('div', {
      class: 'card rec tap' + (cont ? ' cfrow' : '') + (on ? ' sel' : '') + (alt ? ' alt' : '') + (rc ? ' hlrow' : ''),
      style: rc ? `--hl-bg: ${rc.bg}; --hl-fg: ${rc.fg}` : cont ? contBg(alt) : null,
      'aria-pressed': sel ? String(on) : null,
      onclick: () => {
        if (Date.now() - pressEnd < 500) return; // clicul de după apăsarea lungă
        if (!sel) {
          if (gf) vs.activeGroup = recordGroupKey(t, r, gf); // grupul elementului devine grupul activ
          return go(recHash(t, r));
        }
        if (on) sel.delete(r.id); else sel.add(r.id);
        el.replaceWith(card(r, alt));
        selChanged();
      },
    },
    sel ? checkMark(on) : null,
    h('div', { class: 'grow' },
      cont ? recordGrid(cont, t, r) : renderCardRows(t, r, layout, { onEdit: sel ? null : onEdit, rel }),
      isIncomplete(t, r) ? h('span', { class: 'badge warn' }, 'incomplet') : null),
    img);
    el._rec = r;
    el._alt = alt;
    // apăsare lungă pe un card: intră în modul selecție cu acel card bifat
    if (!sel) {
      let timer = null, sx = 0, sy = 0;
      const cancel = () => { clearTimeout(timer); timer = null; };
      el.addEventListener('pointerdown', e => {
        sx = e.clientX; sy = e.clientY;
        timer = setTimeout(() => {
          timer = null;
          pressEnd = Date.now() + 10000;
          // cardul se înlocuiește; ridicarea degetului se prinde la nivelul documentului
          document.addEventListener('pointerup', () => { pressEnd = Date.now(); }, { once: true });
          navigator.vibrate?.(30);
          enterSel(r.id);
        }, 550);
      });
      el.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
      el.addEventListener('pointerup', cancel);
      el.addEventListener('pointercancel', cancel);
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
    return el;
  }

  // Bara de subtitlu a unui grup: valoarea centrată și numărul de înregistrări; săgeata din stânga
  // strânge/desface grupul, atingerea barei îl face grup activ (panoul de totaluri de jos îi arată
  // totalurile), iar butonul + deschide o înregistrare nouă cu valoarea grupului deja completată.
  const gColor = g => (gf && g.label ? choiceColor(gf, g.label) : '');
  function groupBar(g, closed) {
    const label = g.label || '(fără valoare)';
    const pick = () => setActiveGroup(vs.activeGroup === g.key ? null : g.key);
    const bar = h('div', {
      class: 'gbar' + (closed ? ' closed' : '') + (vs.activeGroup === g.key ? ' on' : ''),
      role: 'button', tabindex: '0', title: 'Totalurile acestui grup',
      onclick: pick, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } },
    },
    h('button', {
      type: 'button', class: 'icon-btn gchev', 'aria-expanded': String(!closed),
      'aria-label': closed ? 'Desface grupul' : 'Strânge grupul',
      onclick: e => {
        e.stopPropagation();
        vs.collapsed = vs.collapsed || {};
        if (closed) delete vs.collapsed[g.key]; else vs.collapsed[g.key] = true;
        renderRows(computeRows(t, cache.records, vs));
      },
    }, icon(closed ? 'right' : 'down')),
    h('div', { class: 'gmid' },
      h('div', { class: 'gtitle' }, gColor(g) ? h('span', { class: 'vdot', style: `--pc: ${gColor(g)}` }) : null, label, h('span', { class: 'gcount' }, ` (${g.rows.length})`))),
    sel || isSub ? h('span', {}) : h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': `Adaugă în „${label}”`, title: `Adaugă în „${label}”`,
      onclick: e => {
        e.stopPropagation();
        vs.activeGroup = g.key;
        const p = { ...(tabPreset() || {}), ...(g.key ? { [gf.id]: structuredClone(g.value) } : {}) };
        state.preset = Object.keys(p).length ? p : null;
        go(`#/t/${tid}/r/new`);
      },
    }, icon('plus')),
    // coșul: șterge înregistrările afișate în grup (cu filtrele, căutarea și tabul actual)
    sel ? null : h('button', {
      type: 'button', class: 'icon-btn gtrash', 'aria-label': `Șterge înregistrările din „${label}”`, title: `Șterge înregistrările din „${label}”`,
      onclick: e => { e.stopPropagation(); deleteGroup(g, label); },
    }, icon('trash')));
    bar._g = g;
    bar._closed = closed;
    return bar;
  }

  async function deleteGroup(g, label) {
    const n = g.rows.length;
    const extra = vs.filters.length || vs.q.trim() || (tf && vs.tab != null) ? ' (doar cele afișate acum, cu filtrele actuale)' : '';
    const note = await subNote(g.rows.map(r => r.id));
    if (!(await confirmBox(`Ștergi ${n === 1 ? 'înregistrarea' : `cele ${n} înregistrări`} din grupul „${label}”${extra}?${note}`, 'Șterge', true))) return;
    const ids = new Set(g.rows.map(r => r.id));
    const snap = await trashRecords(t, [...ids]);
    cache.records = cache.records.filter(r => !ids.has(r.id));
    if (vs.activeGroup === g.key) vs.activeGroup = null;
    undoToast(n === 1 ? 'O înregistrare ștearsă' : `${n} înregistrări șterse`, snap, reloadList);
    refresh();
  }

  function renderTabs(v) {
    lastTabs = v.tabs;
    tabsEl.hidden = !v.tabs;
    if (!v.tabs) return;
    const all = searchAndFilterCount;
    const btn = (key, label, n, c = key && tf ? choiceColor(tf, label) : '') => h('button', {
      type: 'button', role: 'tab', class: 'tab' + (v.tab === key ? ' on' : '') + (c ? ' clr' : ''), 'aria-selected': String(v.tab === key),
      style: c ? `--pc: ${c}; --pi: ${inkOn(c)}` : null,
      onclick: () => { vs.tab = key; vs.activeGroup = null; refresh(); },
    }, label, h('span', { class: 'tabn' }, String(n)));
    tabsEl.replaceChildren(btn(null, 'Toate', all()), ...v.tabs.map(x => btn(x.key, x.label || '(fără valoare)', x.count)));
    requestAnimationFrame(() => tabsEl.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }
  // numărul de înregistrări din „Toate” (căutare + filtre, fără tab)
  const searchAndFilterCount = () => computeView(t, cache.records, { ...vs, tab: null }).rows.length;

  function setActiveGroup(key) {
    vs.activeGroup = key;
    listEl.querySelectorAll('.gbar').forEach(b => b.classList.toggle('on', b._g.key === key));
    renderTotals();
  }

  function renderRows(rows) {
    io?.disconnect();
    listEl.replaceChildren();
    if (!rows.length) {
      listEl.append(cache.records.length
        ? emptyState('Niciun rezultat', 'Modifică filtrele sau căutarea.')
        : emptyState('Nicio înregistrare', 'Apasă + pentru a adăuga prima înregistrare.'));
      return;
    }
    // elementele listei: carduri, iar la grupare și barele de subtitlu ale grupurilor
    const items = [];
    const groups = groupRows(t, rows, gf);
    if (groups) {
      for (const g of groups) {
        const closed = !!vs.collapsed?.[g.key];
        items.push({ g, closed });
        if (!closed) g.rows.forEach((r, i) => items.push({ r, alt: i % 2 === 1 }));
      }
    } else rows.forEach((r, i) => items.push({ r, alt: i % 2 === 1 }));
    let n = 0;
    const more = () => {
      const frag = document.createDocumentFragment();
      items.slice(n, n + 60).forEach(it => frag.append(it.g ? groupBar(it.g, it.closed) : card(it.r, it.alt)));
      n += 60;
      listEl.append(frag);
      if (n < items.length) {
        const s = h('div', { class: 'sentinel' });
        listEl.append(s);
        // contează ultima notificare: la o derulare rapidă pot sosi deodată „nu se vede” și „se vede”
        io = new IntersectionObserver(es => { if (es[es.length - 1].isIntersecting) { io.disconnect(); s.remove(); more(); } }, { rootMargin: '600px' });
        io.observe(s);
      }
    };
    more();
  }

  // Un singur panou de totaluri, jos: pentru înregistrările selectate, altfel pentru grupul activ
  // (ultimul subtitlu sau element atins), altfel pentru toată lista filtrată.
  function renderTotals() {
    const all = computeRows(t, cache.records, vs);
    let rows = all, caption = null;
    if (sel && sel.size) rows = all.filter(r => sel.has(r.id));
    else if (gf && vs.activeGroup != null) {
      const g = groupRows(t, all, gf)?.find(x => x.key === vs.activeGroup);
      if (g) { rows = g.rows; caption = g.label || '(fără valoare)'; } else vs.activeGroup = null;
    }
    const tot = computeTotals(t, rows).filter(x => !caption || x.field.id !== gf.id);
    foot.hidden = !tot.length;
    foot.replaceChildren(...[
      caption ? h('div', { class: 'tcap' },
        h('span', {}, 'Totaluri: ', h('b', {}, caption), ` (${rows.length})`),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Totaluri pentru toată lista', title: 'Toată lista', onclick: () => setActiveGroup(null) }, icon('x'))) : null,
      ...renderTotalRows(tot)].filter(Boolean));
    requestAnimationFrame(() => document.body.style.setProperty('--foot', (foot.hidden ? 0 : foot.offsetHeight) + 'px'));
  }

  function renderChips() {
    chips.replaceChildren(vs.ids ? h('span', { class: 'chip on' }, icon('check'),
      h('span', { class: 'tap', onclick: selectionsSheet }, `Selecția „${vs.fixedName || ''}”`),
      h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Arată toate înregistrările', onclick: () => { vs.ids = null; vs.fixedName = ''; refresh(); } }, icon('x'))) : '',
    ...vs.filters.map((fl, i) => h('span', { class: 'chip on' },
      h('span', { class: 'tap', onclick: async () => { const r = await filterDialog(t, fl); if (r) { vs.filters[i] = r; refresh(); } } }, filterLabel(t, fl)),
      h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Elimină filtrul', onclick: () => { vs.filters.splice(i, 1); refresh(); } }, icon('x')))));
    if (vs.sort) {
      const f = findSortField(t, vs.sort.fid);
      const label = vs.sort.fid === '_seq' ? 'Ordinea adăugării' : f ? `${sortLabel(f, vs.sort)} ${vs.sort.dir > 0 ? '↑' : '↓'}` : null;
      if (label) chips.append(h('span', { class: 'chip' }, icon('sort'), h('span', { class: 'tap', onclick: () => sortSheet(t, vs, refresh) }, label),
        h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Sortare implicită', onclick: () => { vs.sort = null; refresh(); } }, icon('x'))));
    }
    chips.hidden = !chips.children.length;
  }

  function refresh() {
    const v = computeView(t, cache.records, vs);
    if (vs.tab != null && v.tab == null) vs.tab = null; // tabul ales nu mai există
    const rows = v.rows;
    renderTabs(v);
    state.order[tid] = rows.map(r => r.id);
    renderChips();
    const total = cache.records.length;
    countEl.textContent = rows.length === total ? `${total} înregistrări` : `${rows.length} din ${total} înregistrări`;
    renderRows(rows);
    renderCont(rows);
    renderTotals();
    if (sel) selChanged();
  }
  refresh();
}

// ================= Formular =================
function initialData(t, recs) {
  const prev = recs.reduce((m, r) => (!m || (r.seq || 0) > (m.seq || 0) ? r : m), null);
  const data = {};
  for (const f of t.fields) {
    const d = f.def || {};
    let v = null;
    if (d.mode === 'fixed') v = d.value;
    else if (d.mode === 'previous' && prev) v = prev.data[f.id];
    else if (d.mode === 'now') {
      if (f.type === 'date') v = todayISO();
      else if (f.type === 'time') v = nowTime();
      else if (f.type === 'datetime') v = todayISO() + 'T' + nowTime();
    }
    if (!isEmpty(v)) data[f.id] = Array.isArray(v) ? v.slice() : v;
  }
  return data;
}

function suggestionsFor(f, recs) {
  const freq = new Map();
  for (const r of recs) {
    const v = r.data[f.id];
    if (isEmpty(v)) continue;
    const s = String(v);
    freq.set(s, (freq.get(s) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 300).map(e => e[0]);
}

// Verifică valoarea unui câmp după regulile lui (folosit în formular și la editarea din listă).
// Întoarce { error } sau { value } (valoarea poate fi aliniată la forma din tabelul sursă).
function checkValue(f, v, recs, recId, lk) {
  const base = { ...f, list: { on: false } };
  if (isEmpty(v)) return f.required && can.require(f.type) ? { error: 'Câmpul este obligatoriu' } : { value: v };
  if (can.minmax(f.type)) {
    const mn = f.min !== '' && f.min != null ? parseValue(base, String(f.min)).value : null;
    const mx = f.max !== '' && f.max != null ? parseValue(base, String(f.max)).value : null;
    if (!isEmpty(mn) && compareVals(v, mn) < 0) return { error: `Minim ${show(f, mn)}` };
    if (!isEmpty(mx) && compareVals(v, mx) > 0) return { error: `Maxim ${show(f, mx)}` };
  }
  if (can.maxLength(f.type) && +f.maxLength > 0 && String(v).length > +f.maxLength) {
    return { error: `Maxim ${f.maxLength} caractere (acum ${String(v).length})` };
  }
  if (lk) {
    const fix = x => {
      const hit = lk.values.find(y => norm(y) === norm(toRaw(f, x)) || equalVals(parseValue(base, y).value, x));
      if (hit == null && lk.strict) return { error: `„${toRaw(f, x)}” nu există în „${lk.source}”` };
      // scrierea se aliniază la forma din tabelul sursă (majuscule, diacritice)
      return { value: hit != null && typeof x === 'string' ? hit : x };
    };
    const parts = (Array.isArray(v) ? v : [v]).map(fix);
    const bad = parts.find(r => r.error);
    if (bad) return bad;
    v = Array.isArray(v) ? parts.map(r => r.value) : parts[0].value;
  }
  if (f.unique && can.unique(f.type) && recs.some(r => r.id !== recId && !isEmpty(r.data[f.id]) && equalVals(r.data[f.id], v))) {
    return { error: 'Valoarea există deja în altă înregistrare' };
  }
  return { value: v };
}

// Editarea unei singure valori direct din listă. Întoarce true dacă s-a salvat.
async function quickEdit(t, rec, f) {
  if (isCheckbox(f)) {
    rec.data[f.id] = !rec.data[f.id];
    rec.updated = Date.now();
    await db.saveInreg(rec);
    return true;
  }
  const lk = (await loadLookups(t))[f.id] || null;
  const c = buildInput(f, rec.data[f.id], {
    cid: t.colectieId,
    lookup: lk,
    suggestions: f.suggest && can.suggest(f.type) && !f.list?.on ? suggestionsFor(f, cache.records) : null,
    onChange: () => { err.textContent = ''; },
    onListAdd: async (ff, raw, cat) => {
      if (!ff.list.values.some(v => norm(v) === norm(raw))) { ff.list.values.push(raw); if (cat) ff.choice.catOf[norm(raw)] = cat; await db.saveTabel(t); }
    },
  });
  const err = h('div', { class: 'err-msg' });
  let value;
  setTimeout(() => c.el.querySelector('input:not([type=checkbox]), textarea')?.focus(), 120);
  const ok = await modal({
    title: f.name,
    body: h('div', { class: 'stack qedit' }, c.el, f.hint ? h('div', { class: 'hint' }, f.hint) : null, err),
    buttons: [
      { label: 'Renunță', value: false, cls: 'ghost' },
      {
        label: 'Salvează', value: true, cls: 'primary',
        check: () => {
          const g = c.get();
          const r = g.error ? g : checkValue(f, g.value, cache.records, rec.id, lk);
          if (r.error) { err.textContent = r.error; navigator.vibrate?.(80); return false; }
          value = r.value;
          return true;
        },
      },
    ],
  });
  if (!ok) return false;
  if (isEmpty(value)) delete rec.data[f.id]; else rec.data[f.id] = value;
  rec.updated = Date.now();
  await db.saveInreg(rec);
  return true;
}

// Valorile pentru câmpurile „din alt tabel”: fid -> { values, combo, strict, source }
async function loadLookups(t) {
  const out = {};
  const recsOf = {};
  let all = null;
  for (const f of t.fields) {
    const L = f.lookup;
    if (!L?.on || (!L.tid && !L.names) || !can.lookup(f.type)) continue;
    all = all || await allTables();
    const res = await resolveRef(L, all); // după id sau, dacă lipsește, după numele colecției / tabelului
    const src = res ? { t: res.t, recs: recsOf[res.t.id] || (recsOf[res.t.id] = await sourceRecords(res.t, cache)) } : null;
    const sf = res?.f;
    const source = src ? `${tableLabel(src.t, t.colectieId, all)} › ${sf?.name || '?'}` : 'tabel șters';
    const seen = new Map();
    if (sf) {
      for (const r of src.recs) {
        for (const s of lookupTexts(sf, getVal(src.t, r, sf))) if (!seen.has(norm(s))) seen.set(norm(s), s);
      }
    }
    const values = [...seen.values()].sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }));
    // regula „doar valori existente” nu se aplică dacă sursa a dispărut
    const lk = out[f.id] = { values, combo: !!L.combo, strict: !!L.strict && !!sf, source };
    // butonul +: valoarea nouă devine o înregistrare în tabelul sursă (cu auto-numărul completat)
    if (L.allowAdd && sf && src && !['autonumber', 'formula'].includes(sf.type)) {
      lk.add = async raw => {
        const p = parseValue({ ...sf, list: { on: false } }, raw);
        if (p.error) { toast(p.error, 'err'); return false; }
        const text = lookupTexts(sf, p.value)[0] ?? String(raw);
        if (values.some(v => norm(v) === norm(text))) return true;
        const st = (await db.getTabel(src.t.id)) || src.t;
        const data = { [sf.id]: p.value };
        st.autoNext = st.autoNext || {};
        for (const af of st.fields.filter(x => x.type === 'autonumber')) { const n = st.autoNext[af.id] || 1; data[af.id] = n; st.autoNext[af.id] = n + 1; }
        const now = Date.now();
        const rec = { id: uid(), tabelId: st.id, data, seq: src.recs.reduce((m, r) => Math.max(m, r.seq || 0), 0) + 1, created: now, updated: now };
        await db.saveTabel(st);
        await db.saveInreg(rec);
        src.recs.push(rec);
        values.push(text);
        values.sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }));
        toast(`„${text}” a fost adăugat în „${st.name}”`);
        return true;
      };
    }
  }
  return out;
}

// pid: înregistrarea master (formularul unei înregistrări dintr-un subtabel)
export async function screenForm(ctx, el, tid, rid, pid = null) {
  const t = await loadTable(tid);
  if (!t) return notFound(ctx, el);
  // subtabel: master-ul înregistrării (tabel + înregistrare), pentru legături și pentru Înapoi
  let mt = null, mrec = null;
  if (t.parentTid) {
    if (!pid && rid !== 'new') { const r0 = cache.records.find(r => r.id === rid); if (r0?.pid) { replace(recHash(t, r0)); return; } }
    mt = await db.getTabel(t.parentTid);
    mrec = pid ? await db.getInreg(pid) : null;
    if (!mt || (pid && !mrec)) { toast('Înregistrarea master nu mai există'); replace('#/t/' + tid); return; }
  }
  const base = pid ? `#/t/${tid}/p/${pid}` : `#/t/${tid}`; // adresa înregistrărilor (cu master-ul lor)
  // deschisă dintr-un subformular legat: formularul inserat și Înapoi la înregistrarea master
  const from = state.openForm?.tid === tid ? state.openForm : null;
  const listHash = from?.back || (mrec ? recHash(mt, mrec) : '#/t/' + tid); // Înapoi: formularul master-ului sau lista
  if (!t.fields.length) { replace(listHash); return; }
  await loadSubs(t, cache);
  await loadExt(t, chartExtIds(t)); // graficele din formular: câmpurile din alte tabele (R11 G6)
  const allRecs = cache.records;
  // într-un subtabel: navigarea, valorile unice și „valoarea precedentă” țin de înregistrările aceluiași master
  const recs = pid ? allRecs.filter(r => r.pid === pid) : allRecs;
  const okey = pid ? `${tid}:${pid}` : tid;
  const vs = viewState(tid);
  let order = state.order[okey] || (state.order[okey] = pid ? recs.map(r => r.id) : computeRows(t, recs, vs).map(r => r.id));
  let isNew = rid === 'new';
  let preset = null; // valoarea grupului (adăugare din bara unui grup)
  let presetRO = null;
  let rec;
  let touched = false;
  if (isNew) {
    rec = { id: null, tabelId: tid, data: state.dup || initialData(t, recs), ...(pid ? { pid } : {}) };
    if (mrec) Object.assign(rec.data, linkValues(mt, mrec, t)); // câmpurile legate de master
    if (state.dup) touched = true;
    state.dup = null;
    // adăugare din bara unui grup: valoarea grupului e deja completată (și rămâne pentru „Nou” următor)
    if (state.preset) { preset = state.preset; Object.assign(rec.data, structuredClone(preset)); }
    state.preset = null;
    if (state.presetRO?.tid === tid) presetRO = state.presetRO; // câmpurile legate de master (subformular): doar de citit
    state.presetRO = null;
  } else {
    rec = recs.find(r => r.id === rid);
    if (!rec) { toast('Înregistrarea nu mai există'); replace(listHash); return; }
  }
  let saved = JSON.stringify(rec.data);
  // valorile afișate: ale înregistrării sau ciorna păstrată la schimbarea formularului (modificări nesalvate)
  let vals = rec.data;
  const dkey = `${tid}:${rid}`;
  if (state.formDraft?.key === dkey) { vals = state.formDraft.data; touched = state.formDraft.touched; }
  state.formDraft = null;
  // formularul creat pentru tabel (null = automat); din subformular: formularul inserat
  const fm = from ? (from.formId ? (t.forms || []).filter(x => x.id === from.formId).map(normForm)[0] || null : null) : chosenForm(t);
  const rowsById = new Map();
  let skip = false;

  ctx.back = listHash;
  const linked = new Set([...(mrec ? (t.link || []).map(L => L.cf) : []), ...(presetRO?.fids || [])]); // copiate din master: doar citire
  const updateTitle = () => {
    const i = order.indexOf(rec.id);
    ctx.setTitle(isNew ? `${t.name} · nou` : `${t.name} · ${i >= 0 ? `${i + 1}/${order.length}` : ''}`);
  };
  updateTitle();

  const lookups = await loadLookups(t);

  // --- câmpuri
  const form = h('div', { class: 'form' });
  const ctrls = [];
  const refreshFormulas = () => {
    const tmp = { data: collect().data };
    for (const c of ctrls) if (c.f.type === 'formula') c.c.set(getVal(t, tmp, c.f));
    paintRules(tmp);
    updateCalcs();
  };
  // evidențiere cu culori după regulile câmpurilor (se actualizează la fiecare modificare)
  const paintRules = tmp => {
    for (const c of ctrls) {
      if (!c.f.rules?.length) continue;
      const col = recordColors(t, tmp, c.f);
      // „Se aplică înregistrării”: culoarea marchează tot formularul (bandă sus + fond discret)
      if (c.f.rulesRow) {
        form.classList.toggle('hlform', !!col);
        if (col) { form.style.setProperty('--hl-bg', col.bg); form.style.setProperty('--hl-fg', col.fg); }
        continue;
      }
      c.row.classList.toggle('hl', !!col);
      if (col) { c.row.style.setProperty('--hl-bg', col.bg); c.row.style.setProperty('--hl-fg', col.fg); }
    }
  };
  for (const f of t.fields) {
    // subtabel: subformularul cu înregistrările copil (master-ul se salvează înainte de deschiderea lor)
    if (f.type === 'subtable') {
      const row = h('div', { class: 'frow subrowwrap' },
        h('div', { class: 'flabel' }, f.name, h('span', { class: 'muted' }, ` (${getVal(t, rec, f) ?? 0})`)),
        subform(f, rec, { onOpen: id => openChild(f, id) }));
      rowsById.set(f.id, row);
      continue;
    }
    const ro = f.type === 'autonumber' || f.type === 'formula' || (f.readOnly && !isNew) || linked.has(f.id);
    const c = buildInput(f, f.type === 'formula' ? getVal(t, { ...rec, data: vals }, f) : vals[f.id], {
      readOnly: ro,
      cid: t.colectieId, // câmpurile Parolă: deblocarea colecției
      onChange: () => { touched = true; row.classList.remove('err'); err.textContent = ''; refreshFormulas(); },
      suggestions: f.suggest && can.suggest(f.type) && !f.list?.on ? suggestionsFor(f, recs) : null,
      lookup: lookups[f.id] || null,
      onListAdd: async (ff, raw, cat) => {
        if (!ff.list.values.some(v => norm(v) === norm(raw))) { ff.list.values.push(raw); if (cat) ff.choice.catOf[norm(raw)] = cat; await db.saveTabel(t); }
      },
    });
    const err = h('div', { class: 'err-msg' });
    const row = h('div', { class: 'frow' + (ro ? ' ro' : '') },
      h('div', { class: 'flabel' }, f.name, f.required && can.require(f.type) ? h('span', { class: 'req' }, ' *') : null),
      c.el, f.hint ? h('div', { class: 'hint' }, f.hint) : null, err);
    ctrls.push({ f, c, row, err, ro });
    rowsById.set(f.id, row);
    if (isNew && f.type === 'gps' && f.def?.mode === 'now' && c.locate) c.locate();
  }
  // așezarea: macheta formularului ales (Antet, Detaliu, Subsol) sau câmpurile unul sub altul (formularul automat)
  const subBoxes = [];
  const chartBoxes = []; // graficele din Antet / Subsol: se redesenează după salvare (lista s-a schimbat)
  const other = it => {
    if (it.kind === 'subform') {
      const b = linkedSubform(it, {
        mt: t, getMaster: () => ({ ...rec, data: collect().data }),
        ensureSaved: async () => { if (isNew) touched = true; return commit(); },
        onTotals: () => updateCalcs(),
      });
      subBoxes.push([it, b]);
      return b;
    }
    if (it.kind === 'chart') {
      const c = (t.charts || []).find(x => x.id === it.chartId);
      if (!c) return null;
      const box = h('div', { class: 'fchart' });
      // în Antet / Subsol: înregistrările listei din care s-a deschis formularul (filtrele, tabul), ca totalurile (R10.2);
      // în Detaliu: sursa graficului
      const inHF = fm && [fm.sections.header, fm.sections.footer].some(x => x?.items.includes(it));
      const rows = inHF ? () => listRows({ ...rec, data: collect().data }) : null;
      import('./chartscreen.js').then(m => { const v = m.chartView(t, c, { drill: false, rows }); box.append(v); box._chart = v; requestAnimationFrame(() => v.redraw()); });
      if (inHF) chartBoxes.push(box);
      return box;
    }
    return null;
  };
  const cellFor = it => (it.kind === 'field' || it.kind === 'check' ? rowsById.get(it.fid) || null : staticItem(it) || other(it));
  const headEl = fm ? sectionEl(fm, 'header', cellFor) : null;
  if (fm) { form.classList.add('laid'); form.append(layoutForm(fm, t, rowsById, other)); }
  else form.append(...rowsById.values());
  const footEl = fm ? sectionEl(fm, 'footer', cellFor) : null;
  // casetele calculate: în Detaliu pe înregistrarea curentă; în Antet / Subsol și pe lista din care s-a deschis
  // formularul (filtrele și tabul activ): =COUNT(*), =SUM([Sumă]), [CurrentRecord], [RecordCount]
  let calcRoots = [headEl, form, footEl].filter(x => x?.querySelector('.fcalc'));
  function listRows(tmp) {
    const by = new Map(allRecs.map(r => [r.id, r]));
    const rows = order.map(id => (id === rec.id ? tmp : by.get(id))).filter(Boolean);
    if (isNew) rows.push(tmp);
    return rows;
  }
  let chartTimer = 0;
  function updateCalcs() {
    // graficele din Antet / Subsol urmează valorile înregistrării curente (cu o mică întârziere la tastare)
    if (chartBoxes.length) { clearTimeout(chartTimer); chartTimer = setTimeout(() => { for (const b of chartBoxes) b._chart?.redraw(); }, 400); }
    if (!calcRoots || !calcRoots.length) return;
    const tmp = { ...rec, data: collect().data };
    const i = order.indexOf(rec.id);
    let rows = null;
    const controls = {};
    const base0 = {
      t, rec: tmp, controls, current: isNew ? order.length + 1 : i + 1, count: order.length + (isNew ? 1 : 0),
      subs: Object.fromEntries(subBoxes.map(([it, b]) => [subName(it), b.totals])),
    };
    const ctxFor = el => (el.closest('.fsec') ? { ...base0, rows: rows || (rows = listRows(tmp)) } : base0);
    // numele controalelor: câmpurile numite și casetele calculate (două treceri, pentru dependențe)
    for (const x of [fm.sections.header, fm.sections.detail, fm.sections.footer]) for (const it of x.items) {
      if (it.name && it.kind === 'field') { const f = t.fields.find(g => g.id === it.fid); if (f) controls[it.name] = getVal(t, tmp, f); }
    }
    for (let pass = 0; pass < 2; pass++) {
      for (const root of calcRoots) for (const el of root.querySelectorAll('.fcalc')) {
        if (!el._it.name) continue;
        try { controls[el._it.name] = evalExpr('=' + el._it.expr, ctxFor(el)); } catch { controls[el._it.name] = null; }
      }
    }
    for (const root of calcRoots) fillCalcs(root, ctxFor);
  }
  paintRules({ data: vals });
  if (vals !== rec.data) refreshFormulas();
  updateCalcs();

  function collect() {
    const data = { ...rec.data };
    const errors = [];
    for (const { f, c, ro } of ctrls) {
      if (f.type === 'formula') { delete data[f.id]; continue; }
      if (f.type === 'autonumber' || (ro && !linked.has(f.id))) continue;
      const r = c.get();
      if (r.error) { errors.push([f, r.error]); continue; }
      if (isEmpty(r.value)) delete data[f.id]; else data[f.id] = r.value;
    }
    return { data, errors };
  }

  function validate(data, errors) {
    const bad = new Set(errors.map(e => e[0].id));
    for (const { f, ro } of ctrls) {
      if (bad.has(f.id) || ro || ['formula', 'autonumber'].includes(f.type)) continue;
      const r = checkValue(f, data[f.id], recs, rec.id, lookups[f.id]);
      if (r.error) errors.push([f, r.error]);
      else if (r.value !== data[f.id]) data[f.id] = r.value;
    }
  }

  // Salvează dacă e cazul. Întoarce false dacă înregistrarea nu poate fi părăsită.
  async function commit(silent = false) {
    if (skip) return true;
    if (isNew && !touched) return true; // înregistrare nouă neatinsă: se renunță la ea
    const { data, errors } = collect();
    if (!isNew && !errors.length && JSON.stringify(data) === saved) return true;
    validate(data, errors);
    for (const c of ctrls) { c.row.classList.remove('err'); c.err.textContent = ''; }
    if (errors.length) {
      if (!silent) {
        for (const [f, msg] of errors) {
          const c = ctrls.find(x => x.f.id === f.id);
          c.row.classList.add('err');
          c.err.textContent = msg;
        }
        ctrls.find(x => x.f.id === errors[0][0].id).row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast(errors.length === 1 ? errors[0][0].name + ': ' + errors[0][1] : `Corectează câmpurile marcate (${errors.length})`, 'err');
        navigator.vibrate?.(80);
      }
      return false;
    }
    // parolele scrise acum se criptează (cere deblocarea colecției), înainte de orice altă modificare
    const encData = await encryptPending(t, data);
    if (!encData) { if (!silent) toast('Înregistrarea nu s-a salvat: colecția nu a fost deblocată', 'err'); return false; }
    const now = Date.now();
    const wasNew = isNew;
    if (isNew) {
      rec.id = uid();
      rec.created = now;
      rec.seq = allRecs.reduce((m, r) => Math.max(m, r.seq || 0), 0) + 1;
      const autos = t.fields.filter(f => f.type === 'autonumber');
      for (const f of autos) { const n = t.autoNext[f.id] || 1; encData[f.id] = n; t.autoNext[f.id] = n + 1; }
      if (autos.length) await db.saveTabel(t);
    }
    // imaginile noi / copiate devin fișiere ale înregistrării; cele scoase se șterg după salvare
    rec.data = await persistImages(t, rec.id, encData);
    rec.updated = now;
    await db.saveInreg(rec);
    await cleanupImages(t, rec.id, rec.data);
    // câmpurile de legătură ale înregistrărilor din subtabele urmează valorile noi ale master-ului
    if (!wasNew && subFields(t).length) { const n = await syncLinks(t, rec); if (n && !silent) toast(`${n} înregistrări din subtabele actualizate`); }
    // subformularele legate prin câmpuri: copiii legați de valoarea veche se actualizează doar cu confirmare
    if (!wasNew && fm && !silent && subBoxes.some(([it]) => Array.isArray(it.links))) {
      const n = await relinkChildren(t, fm, { ...rec, data: JSON.parse(saved) }, rec);
      if (n) toast(`${n} înregistrări legate actualizate`);
    }
    for (const c of ctrls) if (c.f.type === 'photo' || c.f.type === 'password') c.c.set(rec.data[c.f.id]);
    if (wasNew) {
      allRecs.push(rec);
      if (recs !== allRecs) recs.push(rec);
      isNew = false;
      for (const c of ctrls) if (c.f.type === 'autonumber') c.c.set(rec.data[c.f.id]);
      setHashSilently(`${base}/r/${rec.id}`);
    }
    saved = JSON.stringify(rec.data);
    touched = false;
    order = state.order[okey] = pid ? recs.map(r => r.id) : computeRows(t, recs, vs).map(r => r.id);
    updateTitle();
    return true;
  }
  ctx.canLeave = () => commit();

  // -> true dacă s-a trecut la altă înregistrare
  async function nav(delta) {
    if (!(await commit())) return false;
    if (!order.length) { toast('Nu există alte înregistrări'); return false; }
    const i = order.indexOf(rec.id);
    const target = i < 0 ? (delta > 0 ? order[0] : order[order.length - 1]) : order[i + delta];
    if (!target) { toast(delta > 0 ? 'Aceasta este ultima înregistrare' : 'Aceasta este prima înregistrare'); return false; }
    replace(`${base}/r/${target}`);
    return true;
  }
  // Deschide o înregistrare dintr-un subtabel (id sau 'new'); înregistrarea master nouă se salvează întâi.
  async function openChild(f, id) {
    if (isNew) touched = true;
    if (!(await commit())) return;
    const kids = (await db.listChildren(rec.id, f.sub.tid)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    state.order[`${f.sub.tid}:${rec.id}`] = kids.map(r => r.id);
    go(`#/t/${f.sub.tid}/p/${rec.id}/r/${id}`);
  }
  const newRec = async () => {
    if (isNew && !touched) return toast('Ești deja pe o înregistrare nouă');
    if (await commit()) { state.preset = preset; state.presetRO = presetRO; replace(`${base}/r/new`); }
  };
  const saveNow = async () => {
    const wasNew = isNew;
    if (!isNew && !touched && JSON.stringify(collect().data) === saved) return toast('Nimic de salvat');
    if (isNew && !touched) return toast('Completează întâi câmpurile');
    if (await commit()) { toast('Salvat'); if (wasNew) rerender(); }
  };
  const duplicate = async () => {
    if (!(await commit())) return;
    const d = structuredClone(rec.data);
    t.fields.forEach(f => { if (f.type === 'autonumber' || (f.unique && can.unique(f.type))) delete d[f.id]; });
    state.dup = d;
    replace(`${base}/r/new`);
  };
  const remove = async () => {
    if (isNew) { skip = true; goBack(listHash); return; }
    const note = await subNote([rec.id]) + (fm ? await orphanNote(t, fm, rec) : '');
    if (!(await confirmBox(`Ștergi această înregistrare?${note}`, 'Șterge', true))) return;
    const i = order.indexOf(rec.id);
    const snap = await trashRecords(t, [rec.id]);
    for (const a of new Set([recs, allRecs])) { const k = a.indexOf(rec); if (k >= 0) a.splice(k, 1); }
    order = state.order[okey] = order.filter(x => x !== rec.id);
    skip = true;
    const rid = rec.id, back = `${base}/r/${rid}`;
    undoToast('Înregistrare ștearsă', snap, () => {
      order = state.order[okey] = [...order.slice(0, i), rid, ...order.slice(i)];
      if (cache.tid === tid) cache.tid = null; // lista se reîncarcă
      go(back);
    });
    const next = order[i] || order[i - 1];
    replace(next ? `${base}/r/${next}` : listHash);
  };
  // Fișa înregistrării ca PDF, după o machetă de tipărire (sau așezare automată, fără machetă).
  async function sheetPdf() {
    if (!(await commit())) return;
    await ex.exportSheets(t, [{ ...rec, data: collect().data }]);
  }
  // Alt formular pentru aceeași înregistrare; modificările nesalvate se păstrează (ciornă).
  async function switchForm() {
    const it = await formSheet(t, fm?.id || '');
    if (!it) return;
    state.formDraft = { key: `${tid}:${isNew ? 'new' : rec.id}`, data: collect().data, touched };
    chooseForm(tid, it.value);
    skip = true;
    rerender(); // același ecran, cu noul formular
  }
  const discard = async () => {
    skip = true;
    if (isNew) goBack(listHash);
    else rerender();
  };

  // Renunță: se iese fără salvare (cu confirmare, dacă s-a modificat ceva)
  const cancel = async () => {
    const dirty = isNew ? touched : JSON.stringify(collect().data) !== saved;
    if (dirty && !(await confirmBox(isNew ? 'Renunți la înregistrarea nouă? Ce ai completat nu se salvează.' : 'Renunți la modificări? Înregistrarea rămâne cum era.', isNew ? 'Renunță la înregistrare' : 'Renunță la modificări', true, 'Continuă editarea'))) return;
    skip = true;
    goBack(listHash);
  };

  ctx.setActions([
    { icon: 'x', label: 'Renunță', run: cancel },
    { icon: 'check', label: 'Salvează', run: saveNow },
    {
      icon: 'more', label: 'Meniu', run: () => sheet(isNew ? 'Înregistrare nouă' : 'Înregistrare', [
        { label: 'Partajează ca text (WhatsApp)', icon: 'share', run: async () => { if (await commit()) ex.shareRecord(t, { data: collect().data }); } },
        !isNew ? { label: 'Duplică înregistrarea', icon: 'copy', run: duplicate } : null,
        { label: isNew ? 'Renunță la înregistrare' : 'Renunță la modificări', icon: 'undo', run: discard },
        !isNew ? { label: 'Șterge înregistrarea', icon: 'trash', danger: true, run: remove } : null,
        screenForms(t).length ? { label: `Formular: ${fm ? fm.name : 'Automat'}…`, icon: 'form', run: switchForm } : null,
        { label: 'Fișă PDF (A4)', icon: 'save', run: sheetPdf },
        { label: 'Design tabel', icon: 'design', run: () => go(`#/t/${tid}/design`) },
      ]),
    },
  ]);

  const bar = h('div', { class: 'formbar' },
    h('button', { type: 'button', class: 'fbtn', onclick: () => nav(-1) }, icon('left'), h('span', {}, 'Precedent')),
    h('button', { type: 'button', class: 'fbtn', onclick: newRec }, icon('plus'), h('span', {}, 'Nou')),
    h('button', { type: 'button', class: 'fbtn', onclick: cancel }, icon('x'), h('span', {}, 'Renunță')),
    h('button', { type: 'button', class: 'fbtn primary', onclick: saveNow }, icon('check'), h('span', {}, 'Salvează')),
    h('button', { type: 'button', class: 'fbtn', onclick: () => nav(1) }, icon('right'), h('span', {}, 'Următor')));
  el.append(...[headEl, form, footEl, bar].filter(Boolean));

  // Glisare stânga / dreapta între înregistrări (ca Următor / Precedent, cu salvarea modificărilor).
  // Formularul urmează degetul; la prima / ultima înregistrare se oprește elastic. Nu pornește din căsuțele
  // de scris, din grafice, din subformulare (au „‹ ›” proprii), din zonele care se derulează lateral
  // și nici când e text selectat.
  const moving = [headEl, form, footEl].filter(Boolean);
  const setX = (x, ms = 0) => moving.forEach(m => {
    m.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : 'none';
    m.style.transform = x ? `translateX(${x}px)` : '';
    m.style.opacity = Math.abs(x) > 60 && ms ? '0' : '';
  });
  const NO_SWIPE = 'input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable], canvas, .picker, .lsub, .subform, .sublist, .fchart, .formbar';
  const scrollsX = (n) => {
    for (; n && n !== el; n = n.parentElement) {
      const ox = getComputedStyle(n).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true;
    }
    return false;
  };
  const hasSide = d => { const i = order.indexOf(rec.id); return i < 0 ? order.length > 0 : !!order[i + d]; };
  let sw = null; // { x, y, dx, horiz }
  el.addEventListener('touchstart', e => {
    const tg = e.target;
    const sel = document.getSelection();
    sw = e.touches.length === 1 && !tg.closest(NO_SWIPE) && !scrollsX(tg) && !(sel && !sel.isCollapsed && String(sel).trim())
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, horiz: null } : null;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (!sw || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (sw.horiz === null && Math.hypot(dx, dy) > 10) sw.horiz = Math.abs(dx) > Math.abs(dy) * 1.2;
    if (!sw.horiz) return;
    sw.dx = dx;
    // fără înregistrare în direcția aceea: rezistență (cel mult ~40 px)
    const free = hasSide(dx < 0 ? 1 : -1);
    setX(free ? dx : Math.sign(dx) * Math.min(40, Math.abs(dx) * 0.25));
  }, { passive: true });
  const endSwipe = async () => {
    const s = sw; sw = null;
    if (!s?.horiz) return;
    const d = s.dx < 0 ? 1 : -1;
    if (Math.abs(s.dx) < 60 || !hasSide(d)) { setX(0, 220); return; }
    setX(-d * el.clientWidth, 160);
    await new Promise(r => setTimeout(r, 160));
    state.slideIn = d;
    if (!(await nav(d))) { state.slideIn = 0; setX(0, 200); } // salvarea n-a mers (ex. câmpuri necesare): formularul revine
  };
  el.addEventListener('touchend', endSwipe, { passive: true });
  el.addEventListener('touchcancel', () => { if (sw?.horiz) setX(0, 220); sw = null; }, { passive: true });
  // formularul deschis prin glisare intră din partea din care a venit degetul
  if (state.slideIn) {
    const d = state.slideIn; state.slideIn = 0;
    moving.forEach(m => m.classList.add(d > 0 ? 'rec-in-r' : 'rec-in-l'));
    setTimeout(() => moving.forEach(m => m.classList.remove('rec-in-r', 'rec-in-l')), 400);
  }

  // Salvare automată când aplicația trece în fundal (doar dacă e validă)
  const onHide = () => { if (document.visibilityState === 'hidden') commit(true); };
  document.addEventListener('visibilitychange', onHide);
  ctx.destroy = () => document.removeEventListener('visibilitychange', onHide);
}
