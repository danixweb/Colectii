// Subformularul legat la completare (etapa 3, R5.6): înregistrările copil ale înregistrării master, arătate cu
// formularul inserat (continuu: rânduri; simplu: „‹ 1 din 3 ›”; automat: câmpurile pe un rând).
// + adaugă un copil cu câmpurile legate completate (doar de citit); atingerea deschide copilul în formularul lui;
// „Deschide pe tot ecranul” arată copiii ca listă filtrată. Subsolul subformularului (ex. =SUM([Sumă]))
// dă valorile citite de master cu [Subformular].[Control].
import * as db from './db.js';
import { h, icon, confirmBox } from './ui.js';
import { go } from './nav.js';
import { state, viewState } from './state.js';
import { normTable, getVal, show, isEmpty } from './fields.js';
import { normForm, recordGrid, sectionEl, staticItem, fillCalcs, fieldDisplay } from './formview.js';
import { makeLinker, resolveSubform, subformItems } from './links.js';
import { evalExpr } from './expr.js';

export const subName = it => it.name || it.text || it.ref?.names?.tab || 'Subformular';
const MEDIA = ['photo', 'signature', 'password', 'subtable'];

// { ct, cfm (null = automat), rows (toate înregistrările copilului), linker } sau { error }
export async function loadSub(it, mt) {
  const r = await resolveSubform(it.ref || {});
  if (!r) return { error: 'Tabelul subformularului nu mai există' };
  const ct = normTable(r.t);
  if (it.ref.formId && !r.fm) return { error: `Macheta „${it.ref.names?.form || ''}” nu mai există` };
  const cfm = r.fm ? normForm(r.fm) : null;
  const rows = (await db.listInreg(ct.id)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const linker = makeLinker(mt, ct, rows, it.links);
  if (linker.broken) return { error: 'Legătura subformularului nu mai e bună: un câmp legat a fost șters', ct };
  return { ct, cfm, rows, linker };
}

// Elementul subformularului. o: { mt, getMaster() -> înregistrarea master (cu valorile de acum),
//   ensureSaved() -> Promise<bool> (master-ul nou se salvează întâi), onTotals() (subsolul s-a calculat) }
export function linkedSubform(it, o) {
  const box = h('div', { class: 'lsub' });
  const head = h('div', { class: 'lsub-h' });
  const body = h('div', { class: 'lsub-b' });
  box.append(head, body);
  box.totals = {};
  let L = null, kids = [], idx = 0;
  const label = subName(it);

  const masterLabel = () => {
    const m = o.getMaster();
    const f = o.mt.fields.find(x => x.showInList && !MEDIA.includes(x.type)) || o.mt.fields.find(x => !MEDIA.includes(x.type));
    const v = f ? getVal(o.mt, m, f) : null;
    return f && !isEmpty(v) ? show(f, v) : '';
  };
  // copilul se deschide în formularul inserat; Înapoi revine la înregistrarea master (adresa ei, după salvare)
  const openForm = () => { state.openForm = { tid: L.ct.id, formId: L.cfm ? L.cfm.id : '', back: location.hash }; };
  async function open(kid) {
    if (!(await o.ensureSaved())) return;
    const m = o.getMaster();
    state.order[it.links === 'pid' ? `${L.ct.id}:${m.id}` : L.ct.id] = kids.map(r => r.id);
    openForm();
    go(it.links === 'pid' ? `#/t/${L.ct.id}/p/${m.id}/r/${kid.id}` : `#/t/${L.ct.id}/r/${kid.id}`);
  }
  async function add() {
    if (!(await o.ensureSaved())) return;
    const m = o.getMaster();
    openForm();
    if (it.links === 'pid') { state.order[`${L.ct.id}:${m.id}`] = kids.map(r => r.id); go(`#/t/${L.ct.id}/p/${m.id}/r/new`); return; }
    const vals = L.linker.values(m);
    state.preset = Object.keys(vals).length ? vals : null;
    state.presetRO = { tid: L.ct.id, fids: Object.keys(vals) }; // câmpurile legate: doar de citit
    state.order[L.ct.id] = kids.map(r => r.id);
    go(`#/t/${L.ct.id}/r/new`);
  }
  function fullScreen() {
    const vs = viewState(L.ct.id);
    const ml = masterLabel();
    Object.assign(vs, { q: '', filters: [], tab: null, ids: kids.map(r => r.id), fixedName: ml ? `${label} · ${ml}` : label, searchOpen: false });
    go('#/t/' + L.ct.id);
  }

  // un rând (copil): detaliul formularului inserat sau, la „Automat”, primele câmpuri pe un rând
  function row(r, i) {
    let content;
    if (L.cfm) content = recordGrid(L.cfm, L.ct, r, x => (x.kind === 'subform' ? h('div', { class: 'muted small' }, '▤ ' + subName(x)) : null));
    else {
      const fs = L.ct.fields.filter(f => !MEDIA.includes(f.type)).slice(0, 4);
      content = h('div', { class: 'lsub-auto' }, fs.map(f => { const v = getVal(L.ct, r, f); return h('span', {}, isEmpty(v) ? '—' : show(f, v)); }));
    }
    const s = L.cfm?.sections.detail;
    const bg = i % 2 && s?.altBg ? s.altBg : s?.bg || '';
    return h('div', { class: 'lsub-row tap' + (i % 2 ? ' alt' : ''), style: bg ? `background:${bg}` : null, role: 'button', tabindex: '0', onclick: () => open(r), onkeydown: e => { if (e.key === 'Enter') open(r); } }, content);
  }

  function draw() {
    const m = o.getMaster();
    kids = m && (it.links !== 'pid' || m.id) ? L.linker.rowsFor(m) : [];
    if (idx >= kids.length) idx = Math.max(0, kids.length - 1);
    head.replaceChildren(
      h('span', { class: 'lsub-t' }, label, h('span', { class: 'muted' }, ` (${kids.length})`)),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Deschide pe tot ecranul: ${label}`, title: 'Deschide pe tot ecranul', onclick: fullScreen }, icon('table')),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Adaugă în ${label}`, title: 'Adaugă', onclick: add }, icon('plus')));
    const single = L.cfm && L.cfm.view !== 'continuous';
    const cellFor = x => (x.kind === 'field' || x.kind === 'check' ? (kids[0] ? fieldDisplay(x, L.ct, kids[0]) : null) : staticItem(x));
    const sh = L.cfm ? sectionEl(L.cfm, 'header', cellFor) : null;
    const sf = L.cfm ? sectionEl(L.cfm, 'footer', cellFor) : null;
    const rowsEl = h('div', { class: 'lsub-rows' });
    if (!kids.length) rowsEl.append(h('p', { class: 'muted small lsub-empty' }, 'Nicio înregistrare.'));
    else if (single) {
      rowsEl.append(row(kids[idx], 0), h('div', { class: 'lsub-nav' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Înregistrarea precedentă', disabled: idx === 0, onclick: () => { idx--; draw(); } }, icon('left')),
        h('span', {}, `${idx + 1} din ${kids.length}`),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Înregistrarea următoare', disabled: idx >= kids.length - 1, onclick: () => { idx++; draw(); } }, icon('right'))));
    } else kids.forEach((r, i) => rowsEl.append(row(r, i)));
    body.replaceChildren(...[sh, rowsEl, sf].filter(Boolean));
    // antetul și subsolul subformularului: calculele pe copiii acestei înregistrări
    const ctx = () => ({ t: L.ct, rec: kids[0] || null, rows: kids, count: kids.length });
    for (const s of [sh, sf]) if (s) fillCalcs(s, ctx);
    box.totals = {};
    for (const x of L.cfm ? L.cfm.sections.footer.items.filter(y => y.kind === 'calc' && y.name) : []) {
      try { box.totals[x.name] = evalExpr('=' + x.expr, ctx()); } catch { box.totals[x.name] = null; }
    }
    o.onTotals?.();
  }

  (async () => {
    L = await loadSub(it, o.mt);
    if (L.error) { head.replaceChildren(h('span', { class: 'lsub-t' }, label)); body.replaceChildren(h('p', { class: 'muted small' }, L.error)); return; }
    draw();
  })();
  box.redraw = () => { if (L && !L.error) draw(); };
  box.ready = () => !!L;
  return box;
}

// După schimbarea unei valori legate în master: câți copii sunt legați de valoarea veche, cu întrebarea dacă se
// actualizează. Dacă nu, copiii rămân cu valoarea veche (nu mai sunt legați). Întoarce numărul celor actualizați.
export async function relinkChildren(mt, fm, oldRec, newRec) {
  let n = 0;
  for (const it of subformItems(fm)) {
    if (!Array.isArray(it.links)) continue;
    const L = await loadSub(it, mt);
    if (L.error) continue;
    const changed = L.linker.pairs.some(p => JSON.stringify(getVal(mt, oldRec, p.mf) ?? null) !== JSON.stringify(getVal(mt, newRec, p.mf) ?? null));
    if (!changed) continue;
    const kids = L.linker.rowsFor(oldRec);
    if (!kids.length) continue;
    const k = kids.length;
    const msg = `${k === 1 ? 'O înregistrare' : `${k} înregistrări`} din „${L.ct.name}” ${k === 1 ? 'este legată' : 'sunt legate'} de valoarea veche. ${k === 1 ? 'O actualizezi' : 'Le actualizezi'} cu valoarea nouă? Dacă nu, ${k === 1 ? 'rămâne' : 'rămân'} cu valoarea veche și nu mai ${k === 1 ? 'apare' : 'apar'} la această înregistrare.`;
    if (!(await confirmBox(msg, 'Actualizează'))) continue;
    const vals = L.linker.values(newRec);
    for (const r of kids) { r.data = { ...r.data, ...vals }; r.updated = Date.now(); await db.saveInreg(r); }
    n += k;
  }
  return n;
}

// La ștergerea master-ului: copiii din alte tabele nu se șterg; textul spune câți rămân fără master.
export async function orphanNote(mt, fm, rec) {
  const parts = [];
  for (const it of subformItems(fm)) {
    if (!Array.isArray(it.links)) continue;
    const L = await loadSub(it, mt);
    if (L.error) continue;
    const n = L.linker.rowsFor(rec).length;
    if (n) parts.push(`${n} din „${L.ct.name}”`);
  }
  return parts.length ? ` Înregistrările legate (${parts.join(', ')}) nu se șterg: rămân fără înregistrare master.` : '';
}
