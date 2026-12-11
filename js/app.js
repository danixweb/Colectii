// Punctul de pornire: rute, ecranele Colecții și Tabele.
import * as db from './db.js';
import { h, icon, toast, confirmBox, promptBox, sheet, fab, emptyState, listItem, alertBox } from './ui.js';
import { collectionSettings, tableSettings, cardStyle, cardTotalsEl } from './settings.js';
import { start, go, render as rerender } from './nav.js';
import { cache, invalidate, viewState, state } from './state.js';
import { screenDesign, screenCamp, notFound } from './design.js';
import { screenLista, screenForm, computeRows } from './records.js';
import { chooseForm } from './formview.js';
import { migrateForm, isReport } from './sections.js';
import { screenFormEdit } from './formeditor.js';
import { screenImport, startCsvImport } from './csv.js';
import * as files from './files.js';
import { uid, uniqueName } from './format.js';
import { duplicateCollection, duplicateTable, moveTable, importTable } from './serialize.js';
import { PREDEFINED, myTemplates, saveAsTemplate, deleteTemplate, templateJson } from './templates.js';
import { migrateImages } from './media.js';
import { isUnlocked, lock } from './crypto.js';
import * as backup from './backup.js';
import { storageScreen } from './storage.js';
import { screenGhid } from './guide.js';
import { screenGrafice, screenGrafic, screenGraficEdit } from './chartscreen.js';
import { screenPanouri, screenPanou, dashChips } from './dashboard.js';
import { screenCos, trashCollection, trashTable, undoTrash, autoPurge, trashCount, trashLabel } from './trash.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ================= Colecții =================
async function screenColectii(ctx, el) {
  ctx.setTitle('Colecții');
  ctx.setActions([{
    icon: 'more', label: 'Meniu', run: async () => sheet('Colecții', [
      { label: trashLabel(await trashCount()), icon: 'trash', run: () => go('#/cos') },
      { label: 'Deschide structură…', icon: 'folder', run: () => files.openStructure() },
      { label: 'Deschide date…', icon: 'upload', run: () => files.openData() },
      { label: 'Google Drive…', icon: 'cloud', run: () => backup.driveMenu() },
      { label: 'Spațiu ocupat…', icon: 'db', run: storageScreen },
      { label: 'Ghid de utilizare', icon: 'form', run: () => go('#/ghid') },
      { label: 'Despre aplicație', icon: 'info', run: about },
    ]),
  }]);
  const cols = (await db.listColectii()).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  const banner = backup.autoBanner();
  if (banner) el.append(banner);
  if (!cols.length) {
    el.append(emptyState('Nicio colecție încă',
      'O colecție este o bază de date cu unul sau mai multe tabele. Apasă + pentru a crea una sau deschide o structură salvată din meniul ⋮.'));
    el.append(h('div', { class: 'empty-act' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => go('#/ghid') }, icon('form'), 'Ghid de utilizare')));
  }
  // cardurile colecțiilor: câte 2 pe rând, fiecare cu culoarea aleasă în Setările colecției
  const grid = h('div', { class: 'colgrid' });
  for (const c of cols) {
    const n = (await db.listTabele(c.id)).filter(t => !t.parentTid).length; // subtabelele nu se numără
    const lb = backup.lastBackup(c.id);
    grid.append(h('div', {
      class: 'colcard tap' + (c.color ? ' clr' : ''), style: cardStyle(c.color), role: 'button', tabindex: '0',
      onclick: () => go('#/c/' + c.id), onkeydown: e => { if (e.key === 'Enter') go('#/c/' + c.id); },
    },
    h('div', { class: 'cc-top' }, h('span', { class: 'cc-ic' }, icon('db')),
      h('button', { type: 'button', class: 'icon-btn cc-menu', 'aria-label': 'Opțiuni', onclick: e => { e.stopPropagation(); colMenu(c); } }, icon('more'))),
    h('div', { class: 'cc-ttl' }, c.name),
    h('div', { class: 'cc-sub' }, plural(n, 'tabel', 'tabele')),
    c.dashPin ? dashChips(c, c.dashPin) : null,
    lb ? h('div', { class: 'cc-sub cc-drive', title: 'Ultima copie în Google Drive: ' + backup.fmtWhen(lb) }, icon('cloud'), 'salvată ' + backup.fmtShort(lb)) : null));
  }
  if (cols.length) el.append(grid);
  el.append(fab(async () => {
    const name = await promptBox('Colecție nouă', '', { placeholder: 'Nume colecție', okLabel: 'Creează' });
    if (!name) return;
    const c = { id: uid(), name: uniqueName(name, cols.map(x => x.name)), created: Date.now() };
    await db.saveColectie(c);
    go('#/c/' + c.id);
  }, 'plus', 'Colecție nouă'));
}

async function colMenu(c) {
  const nt = await trashCount(c.id);
  return sheet(c.name, [
    { label: 'Setările colecției…', icon: 'settings', run: async () => { if (await collectionSettings(c)) rerender(); } },
    { label: 'Panouri de bord…', sub: 'grafice din mai multe tabele, pe un ecran', icon: 'dashboard', run: () => go(`#/c/${c.id}/panouri`) },
    { label: 'Salvează structura (fișier)', icon: 'save', run: () => files.saveStructure(c) },
    { label: 'Salvează datele (fișier)', icon: 'download', run: () => files.saveData(c) },
    { label: 'Încarcă date în colecție…', icon: 'upload', run: () => files.openData(c.id) },
    { label: 'Salvează în Google Drive', icon: 'cloud', run: () => backup.saveToDrive(c) },
    { label: 'Restaurează din Google Drive…', icon: 'download', run: () => backup.restoreFromDrive(c.id) },
    { label: 'Deschide tabel din fișier…', icon: 'folder', run: () => files.openTable(c.id) },
    { label: 'Importă tabel din CSV…', icon: 'table', run: () => startCsvImport(c.id) },
    { label: 'Duplică structura', icon: 'copy', run: () => duplicateColectie(c) },
    // blocarea rapidă rămâne în meniu; parola principală și amprenta sunt în Setările colecției
    c.crypto && isUnlocked(c.id) ? { label: 'Blochează parolele acum', icon: 'lock', run: () => { lock(c.id); toast('Parolele sunt blocate'); } } : null,
    { label: trashLabel(nt), icon: 'trash', run: () => go('#/cos/' + c.id) },
    { label: 'Șterge colecția', icon: 'trash', danger: true, run: () => deleteColectie(c) },
  ]);
}

async function duplicateColectie(c) {
  await duplicateCollection(c.id, c.name + ' (copie)');
  toast('Structura a fost duplicată');
  rerender();
}

async function deleteColectie(c) {
  const tabs = await db.listTabele(c.id);
  let n = 0;
  for (const t of tabs) n += await db.countInreg(t.id);
  if (!(await confirmBox(`Ștergi colecția „${c.name}” cu ${plural(tabs.length, 'tabel', 'tabele')} și ${plural(n, 'înregistrare', 'înregistrări')}? Colecția ajunge în coșul de gunoi, de unde se poate restabili.`, 'Șterge', true))) return;
  const snap = await trashCollection(c);
  invalidate();
  toast('Colecția a fost mutată în coș', '', { label: 'Anulează', run: async () => { await undoTrash(snap); toast('Ștergerea a fost anulată'); go('#/c/' + c.id); } });
  if (location.hash === '#/' || location.hash === '') rerender(); else go('#/');
}

// ================= Tabele =================
async function screenTabele(ctx, el, cid) {
  const c = await db.getColectie(cid);
  if (!c) return notFound(ctx, el);
  ctx.setTitle(c.name);
  ctx.back = '#/';
  ctx.setActions([{ icon: 'more', label: 'Meniu', run: () => colMenu(c) }]);
  const all = await db.listTabele(cid);
  const tabs = all.filter(t => !t.parentTid); // subtabelele se deschid din tabelul lor
  // panourile de bord ale colecției, ca butoane mici, deasupra tabelelor
  const dc = dashChips(c);
  if (dc) el.append(h('div', { class: 'dash-row' }, h('span', { class: 'muted small' }, 'Panouri:'), dc));
  if (!tabs.length) {
    el.append(emptyState('Niciun tabel', 'Apasă + pentru a crea un tabel sau importă unul din CSV (meniul ⋮).'));
  }
  for (const t of tabs) {
    const n = await db.countInreg(t.id);
    const card = listItem({
      title: t.name,
      sub: `${plural(t.fields.length, 'câmp', 'câmpuri')} · ${plural(n, 'înregistrare', 'înregistrări')}`,
      ic: 'table',
      onclick: () => go(t.fields.length ? '#/t/' + t.id : `#/t/${t.id}/design`),
      menu: () => sheet(t.name, [
        { label: 'Design (câmpuri)', icon: 'design', run: () => go(`#/t/${t.id}/design`) },
        { label: 'Setările tabelului…', icon: 'settings', run: async () => { if (await tableSettings(t)) { if (cache.tid === t.id) cache.table.name = t.name; rerender(); } } },
        { label: 'Duplică doar structura', icon: 'copy', run: () => duplicateTabel(t, false) },
        { label: 'Duplică cu date', icon: 'copy', run: () => duplicateTabel(t, true) },
        { label: 'Duplică în altă colecție…', icon: 'copy', run: () => copyToCollection(t) },
        { label: 'Salvează tabelul (fișier)…', icon: 'save', run: () => files.saveTable(t) },
        { label: 'Salvează ca șablon…', icon: 'save', run: () => saveTemplate(t) },
        { label: 'Mută în altă colecție…', icon: 'folder', run: () => moveToCollection(t, n) },
        { label: 'Șterge tabelul', icon: 'trash', danger: true, run: () => deleteTabel(t, n) },
      ]),
    });
    el.append(card);
    // totalurile alese în Setările tabelului, sub numărul de înregistrări
    const tot = n ? await cardTotalsEl(t).catch(() => null) : null;
    if (tot) card.querySelector('.grow').append(tot);
    // formularele, rapoartele și graficele tabelului: carduri mici, deschise dintr-o atingere
    const subs = tableSubs(t);
    if (subs) card.querySelector('.grow').append(subs);
  }
  el.append(fab(() => newTable(cid, all, tabs), 'plus', 'Tabel nou'));
}

// Cardurile mici din cardul unui tabel: formulare (deschid prima înregistrare din listă cu formularul ales),
// rapoarte (se creează PDF-ul, cu dialogul de deschidere) și grafice.
function tableSubs(t) {
  const forms = (t.forms || []).map(migrateForm);
  const items = [
    ...forms.filter(f => !isReport(f)).map(f => ({ ic: 'form', kind: 'Formular', name: f.name, run: () => openWithForm(t, f) })),
    ...forms.filter(isReport).map(f => ({ ic: 'report', kind: 'Raport', name: f.name, run: async () => (await import('./reportui.js')).openReport(t.id, f.id) })),
    ...(t.charts || []).map(c => ({ ic: 'chart', kind: 'Grafic', name: c.name, run: () => go(`#/t/${t.id}/grafic/${c.id}`) })),
  ];
  if (!items.length) return null;
  return h('div', { class: 'tsubs' }, items.map(x => h('button', {
    type: 'button', class: 'tsub', title: `${x.kind}: ${x.name}`, 'aria-label': `${x.kind}: ${x.name}`,
    onclick: e => { e.stopPropagation(); x.run(); },
  }, icon(x.ic), h('span', {}, x.name))));
}
async function openWithForm(t, f) {
  chooseForm(t.id, f.id);
  state.openForm = null;
  if (f.view === 'continuous') { go('#/t/' + t.id); return; } // formularul continuu: lista arată rândurile lui
  const recs = await db.listInreg(t.id);
  const first = recs.length ? computeRows(t, recs, viewState(t.id))[0] : null;
  go(first ? `#/t/${t.id}/r/${first.id}` : `#/t/${t.id}/r/new`);
}

// Tabel nou: gol (se deschide designul) sau dintr-un șablon (predefinit ori din șabloanele mele).
async function newTable(cid, all, tabs) {
  const mine = myTemplates();
  const it = await sheet('Tabel nou', [
    { label: 'Tabel gol (aleg eu câmpurile)', icon: 'design', value: 'empty' },
    ...PREDEFINED.map(p => ({ label: p.name, sub: p.desc, icon: p.icon, value: p })),
    ...mine.map(m => ({
      label: m.name, sub: 'Șablonul meu', icon: 'save', value: m,
      aside: { icon: 'trash', label: `Șterge șablonul „${m.name}”`, run: async () => {
        if (await confirmBox(`Ștergi șablonul „${m.name}”? Tabelele create din el rămân.`, 'Șterge', true)) { deleteTemplate(m.id); toast('Șablonul a fost șters'); }
        return newTable(cid, all, tabs);
      } },
    })),
  ]);
  if (!it) return;
  const tpl = it.value;
  const name = await promptBox('Tabel nou', tpl === 'empty' ? '' : tpl.name, { placeholder: 'Nume tabel', okLabel: 'Creează' });
  if (!name) return;
  if (tpl === 'empty') {
    const t = { id: uid(), colectieId: cid, name: uniqueName(name, all.map(x => x.name)), order: tabs.length, fields: [], autoNext: {}, created: Date.now() };
    await db.saveTabel(t);
    return go(`#/t/${t.id}/design`);
  }
  const r = await importTable(templateJson(tpl, name), cid);
  if (!r) return;
  invalidate();
  toast(`Tabelul „${r.t.name}” a fost creat din șablon`);
  go('#/t/' + r.t.id);
}

async function saveTemplate(t) {
  const name = await promptBox('Salvează ca șablon', t.name, { placeholder: 'Numele șablonului', okLabel: 'Salvează' });
  if (!name) return;
  if (myTemplates().some(x => x.name === name) && !(await confirmBox(`Există deja șablonul „${name}”. Îl înlocuiești?`, 'Înlocuiește'))) return;
  await saveAsTemplate(t, name);
  toast(`Șablonul „${name}” a fost salvat: îl găsești la + (Tabel nou), în orice colecție`);
}

async function duplicateTabel(t, withData) {
  await duplicateTable(t, { withData }); // cu subtabelele lui; imaginile se copiază
  toast('Tabelul a fost duplicat');
  rerender();
}

// Colecția destinație (alta decât a tabelului) sau una nouă. -> colecția sau null
async function pickCollection(t, title) {
  const cols = (await db.listColectii()).filter(c => c.id !== t.colectieId).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  const it = await sheet(title, [
    ...cols.map(c => ({ label: c.name, icon: 'db', value: c })),
    { label: 'Colecție nouă…', icon: 'plus', value: 'new' },
  ]);
  if (!it) return null;
  if (it.value !== 'new') return it.value;
  const all = await db.listColectii();
  const name = await promptBox('Colecție nouă', '', { placeholder: 'Nume colecție', okLabel: 'Creează' });
  if (!name) return null;
  const c = { id: uid(), name: uniqueName(name, all.map(x => x.name)), created: Date.now() };
  await db.saveColectie(c);
  return c;
}

async function copyToCollection(t) {
  const c = await pickCollection(t, `Duplică „${t.name}” în…`);
  if (!c) return;
  const it = await sheet(`Duplică în „${c.name}”`, [
    { label: 'Doar structura', icon: 'design', value: false },
    { label: 'Structura și datele', icon: 'table', value: true },
  ]);
  if (!it) return;
  const dest = await db.listTabele(c.id);
  const nt = await duplicateTable(t, { withData: it.value, cid: c.id, name: uniqueName(t.name, dest.map(x => x.name)) });
  if (!nt) return toast('Copierea s-a oprit: colecțiile trebuie deblocate pentru câmpurile Parolă', 'err');
  toast(`„${t.name}” a fost copiat în „${c.name}”`);
  rerender();
}

async function moveToCollection(t, n) {
  const c = await pickCollection(t, `Mută „${t.name}” în…`);
  if (!c) return;
  const subs = (await db.withSubtables(t.id)).length - 1;
  if (!(await confirmBox(`Muți tabelul „${t.name}”${n ? ` cu ${plural(n, 'înregistrare', 'înregistrări')}` : ''}${subs ? ` și ${plural(subs, 'subtabel', 'subtabele')}` : ''} în colecția „${c.name}”? `
    + 'Machetele, imaginile și legăturile cu alte tabele se păstrează.', 'Mută'))) return;
  if (!(await moveTable(t, c.id))) return toast('Mutarea s-a oprit: colecțiile trebuie deblocate pentru câmpurile Parolă (nimic nu s-a schimbat)', 'err');
  invalidate();
  toast(`„${t.name}” a fost mutat în „${c.name}”`);
  rerender();
}

async function deleteTabel(t, n) {
  const subs = (await db.withSubtables(t.id)).length - 1;
  if (!(await confirmBox(`Ștergi tabelul „${t.name}”${n ? ` cu ${plural(n, 'înregistrare', 'înregistrări')}` : ''}${subs ? ` și ${plural(subs, 'subtabel', 'subtabele')}` : ''}? Tabelul ajunge în coșul de gunoi, de unde se poate restabili.`, 'Șterge', true))) return;
  const snap = await trashTable(t);
  invalidate();
  toast('Tabelul a fost mutat în coș', '', { label: 'Anulează', run: async () => { await undoTrash(snap); toast('Ștergerea a fost anulată'); rerender(); } });
  rerender();
}

function about() {
  return alertBox('Colecții – baze de date simple, direct pe telefon. Datele sunt păstrate pe acest dispozitiv; '
    + 'pentru copii de siguranță folosește Google Drive (meniul ⋮ → Google Drive) sau „Salvează datele” din meniul colecției. '
    + 'Explicațiile pe scurt sunt în meniul ⋮ → Ghid de utilizare.', 'Despre');
}

// ================= Pornire =================
// La intrarea într-un câmp de scris (formular, dialoguri) tot conținutul se selectează, ca să poți
// scrie direct peste el. Atingerile următoare, cât timp câmpul e activ, poziționează cursorul normal.
const SELECT_TYPES = ['text', 'search', 'tel', 'url', 'email', 'number', 'password'];
document.addEventListener('focusin', e => {
  const el = e.target;
  const ok = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && SELECT_TYPES.includes(el.type));
  if (!ok || el.readOnly || el.disabled || !el.value) return;
  const sel = () => {
    if (document.activeElement !== el) return;
    try { el.setSelectionRange(0, el.value.length); } catch { el.select(); } // number nu are setSelectionRange
  };
  sel();
  setTimeout(sel, 0);
  // pe telefon, atingerea care a activat câmpul mută cursorul după focus: selectăm din nou după ea
  const again = () => { setTimeout(sel, 0); el.removeEventListener('click', again); };
  el.addEventListener('click', again);
  setTimeout(() => el.removeEventListener('click', again), 600);
});

// imaginile vechi (păstrate ca text în înregistrări) se mută o singură dată în „fisiere”; apoi pornește aplicația
await migrateImages().then(n => { if (n) toast(`${n} ${n === 1 ? 'imagine a fost mutată' : 'imagini au fost mutate'} în noul format`); }).catch(e => console.error('Migrare imagini:', e));

start([
  [/^#?\/?$/, screenColectii],
  [/^#\/ghid$/, screenGhid],
  [/^#\/cos$/, (ctx, el) => screenCos(ctx, el, null)],
  [/^#\/cos\/([^/]+)$/, screenCos],
  [/^#\/c\/([^/]+)$/, screenTabele],
  [/^#\/c\/([^/]+)\/import$/, screenImport],
  [/^#\/c\/([^/]+)\/panouri$/, screenPanouri],
  [/^#\/c\/([^/]+)\/panou\/([^/]+)$/, screenPanou],
  [/^#\/t\/([^/]+)$/, screenLista],
  [/^#\/t\/([^/]+)\/design$/, screenDesign],
  [/^#\/t\/([^/]+)\/grafice$/, screenGrafice],
  [/^#\/t\/([^/]+)\/grafic\/([^/]+)$/, screenGrafic],
  [/^#\/t\/([^/]+)\/grafic\/([^/]+)\/edit$/, screenGraficEdit],
  [/^#\/t\/([^/]+)\/camp\/([^/]+)$/, screenCamp],
  [/^#\/t\/([^/]+)\/form\/([^/]+)$/, screenFormEdit],
  [/^#\/t\/([^/]+)\/r\/([^/]+)$/, screenForm],
  // înregistrare dintr-un subtabel, cu înregistrarea master
  [/^#\/t\/([^/]+)\/p\/([^/]+)\/r\/([^/]+)$/, (ctx, el, tid, pid, rid) => screenForm(ctx, el, tid, rid, pid)],
]);

db.requestPersist();
autoPurge().catch(e => console.error('Coș:', e)); // golirea automată a coșului de gunoi
backup.startAuto(); // copia automată în Google Drive (dacă e pornită)

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW:', e));
}
