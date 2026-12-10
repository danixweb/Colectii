// Punctul de pornire: rute, ecranele Colecții și Tabele.
import * as db from './db.js';
import { h, toast, confirmBox, promptBox, sheet, fab, emptyState, listItem, alertBox } from './ui.js';
import { start, go, render as rerender } from './nav.js';
import { cache, invalidate } from './state.js';
import { screenDesign, screenCamp, notFound } from './design.js';
import { screenLista, screenForm } from './records.js';
import { screenFormEdit } from './formeditor.js';
import { screenImport, startCsvImport } from './csv.js';
import * as files from './files.js';
import { uid, uniqueName } from './format.js';
import { duplicateCollection, duplicateTable, moveTable } from './serialize.js';
import { migrateImages } from './media.js';
import { changeMaster, isUnlocked, lock, setupBio } from './crypto.js';
import { bioEnabled, bioSupported, bioDisable } from './biometric.js';
import * as backup from './backup.js';
import { storageScreen } from './storage.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ================= Colecții =================
async function screenColectii(ctx, el) {
  ctx.setTitle('Colecții');
  ctx.setActions([{
    icon: 'more', label: 'Meniu', run: () => sheet('Colecții', [
      { label: 'Deschide structură…', icon: 'folder', run: () => files.openStructure() },
      { label: 'Deschide date…', icon: 'upload', run: () => files.openData() },
      { label: 'Google Drive…', icon: 'cloud', run: () => backup.driveMenu() },
      { label: 'Spațiu ocupat…', icon: 'db', run: storageScreen },
      { label: 'Despre aplicație', icon: 'info', run: about },
    ]),
  }]);
  const cols = (await db.listColectii()).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  const banner = backup.autoBanner();
  if (banner) el.append(banner);
  if (!cols.length) {
    el.append(emptyState('Nicio colecție încă',
      'O colecție este o bază de date cu unul sau mai multe tabele. Apasă + pentru a crea una sau deschide o structură salvată din meniul ⋮.'));
  }
  for (const c of cols) {
    const n = (await db.listTabele(c.id)).filter(t => !t.parentTid).length; // subtabelele nu se numără
    const lb = backup.lastBackup(c.id);
    el.append(listItem({ title: c.name, sub: plural(n, 'tabel', 'tabele') + (lb ? ' · Drive: ' + backup.fmtWhen(lb) : ''), ic: 'db', onclick: () => go('#/c/' + c.id), menu: () => colMenu(c) }));
  }
  el.append(fab(async () => {
    const name = await promptBox('Colecție nouă', '', { placeholder: 'Nume colecție', okLabel: 'Creează' });
    if (!name) return;
    const c = { id: uid(), name: uniqueName(name, cols.map(x => x.name)), created: Date.now() };
    await db.saveColectie(c);
    go('#/c/' + c.id);
  }, 'plus', 'Colecție nouă'));
}

function colMenu(c) {
  return sheet(c.name, [
    { label: 'Salvează structura (fișier)', icon: 'save', run: () => files.saveStructure(c) },
    { label: 'Salvează datele (fișier)', icon: 'download', run: () => files.saveData(c) },
    { label: 'Încarcă date în colecție…', icon: 'upload', run: () => files.openData(c.id) },
    { label: 'Salvează în Google Drive', icon: 'cloud', run: () => backup.saveToDrive(c) },
    { label: 'Restaurează din Google Drive…', icon: 'download', run: () => backup.restoreFromDrive(c.id) },
    { label: 'Deschide tabel din fișier…', icon: 'folder', run: () => files.openTable(c.id) },
    { label: 'Importă tabel din CSV…', icon: 'table', run: () => startCsvImport(c.id) },
    { label: 'Redenumește', icon: 'edit', run: () => renameColectie(c) },
    { label: 'Duplică structura', icon: 'copy', run: () => duplicateColectie(c) },
    // parola principală (câmpurile Parolă): doar după ce a fost setată la prima folosire
    c.crypto ? { label: 'Schimbă parola principală…', icon: 'lock', run: () => changeMaster(c.id) } : null,
    c.crypto && bioSupported() ? { label: bioEnabled(c.id) ? 'Oprește deblocarea cu amprenta' : 'Deblocare cu amprentă / Face ID…', icon: 'lock', run: () => setupBio(c.id) } : null,
    c.crypto && isUnlocked(c.id) ? { label: 'Blochează parolele acum', icon: 'lock', run: () => { lock(c.id); toast('Parolele sunt blocate'); } } : null,
    { label: 'Șterge colecția', icon: 'trash', danger: true, run: () => deleteColectie(c) },
  ]);
}

async function renameColectie(c) {
  const name = await promptBox('Redenumește colecția', c.name);
  if (!name || name === c.name) return;
  c.name = name;
  await db.saveColectie(c);
  rerender();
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
  if (!(await confirmBox(`Ștergi colecția „${c.name}” cu ${plural(tabs.length, 'tabel', 'tabele')} și ${plural(n, 'înregistrare', 'înregistrări')}? Operația nu poate fi anulată.`, 'Șterge', true))) return;
  await db.deleteColectie(c.id);
  await bioDisable(c.id);
  invalidate();
  toast('Colecția a fost ștearsă');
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
  if (!tabs.length) {
    el.append(emptyState('Niciun tabel', 'Apasă + pentru a crea un tabel sau importă unul din CSV (meniul ⋮).'));
  }
  for (const t of tabs) {
    const n = await db.countInreg(t.id);
    el.append(listItem({
      title: t.name,
      sub: `${plural(t.fields.length, 'câmp', 'câmpuri')} · ${plural(n, 'înregistrare', 'înregistrări')}`,
      ic: 'table',
      onclick: () => go(t.fields.length ? '#/t/' + t.id : `#/t/${t.id}/design`),
      menu: () => sheet(t.name, [
        { label: 'Design (câmpuri)', icon: 'design', run: () => go(`#/t/${t.id}/design`) },
        { label: 'Redenumește', icon: 'edit', run: () => renameTabel(t) },
        { label: 'Duplică doar structura', icon: 'copy', run: () => duplicateTabel(t, false) },
        { label: 'Duplică cu date', icon: 'copy', run: () => duplicateTabel(t, true) },
        { label: 'Duplică în altă colecție…', icon: 'copy', run: () => copyToCollection(t) },
        { label: 'Salvează tabelul (fișier)…', icon: 'save', run: () => files.saveTable(t) },
        { label: 'Mută în altă colecție…', icon: 'folder', run: () => moveToCollection(t, n) },
        { label: 'Șterge tabelul', icon: 'trash', danger: true, run: () => deleteTabel(t, n) },
      ]),
    }));
  }
  el.append(fab(async () => {
    const name = await promptBox('Tabel nou', '', { placeholder: 'Nume tabel', okLabel: 'Creează' });
    if (!name) return;
    const t = { id: uid(), colectieId: cid, name: uniqueName(name, all.map(x => x.name)), order: tabs.length, fields: [], autoNext: {}, created: Date.now() };
    await db.saveTabel(t);
    go(`#/t/${t.id}/design`);
  }, 'plus', 'Tabel nou'));
}

async function renameTabel(t) {
  const name = await promptBox('Redenumește tabelul', t.name);
  if (!name || name === t.name) return;
  t.name = name;
  await db.saveTabel(t);
  if (cache.tid === t.id) cache.table.name = name;
  rerender();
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
  if (!(await confirmBox(`Ștergi tabelul „${t.name}”${n ? ` cu ${plural(n, 'înregistrare', 'înregistrări')}` : ''}${subs ? ` și ${plural(subs, 'subtabel', 'subtabele')}` : ''}? Operația nu poate fi anulată.`, 'Șterge', true))) return;
  await db.deleteTabel(t.id);
  invalidate();
  toast('Tabelul a fost șters');
  rerender();
}

function about() {
  return alertBox('Colecții – baze de date simple, direct pe telefon. Datele sunt păstrate pe acest dispozitiv; '
    + 'pentru copii de siguranță folosește Google Drive (meniul ⋮ → Google Drive) sau „Salvează datele” din meniul colecției.', 'Despre');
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
  [/^#\/c\/([^/]+)$/, screenTabele],
  [/^#\/c\/([^/]+)\/import$/, screenImport],
  [/^#\/t\/([^/]+)$/, screenLista],
  [/^#\/t\/([^/]+)\/design$/, screenDesign],
  [/^#\/t\/([^/]+)\/camp\/([^/]+)$/, screenCamp],
  [/^#\/t\/([^/]+)\/form\/([^/]+)$/, screenFormEdit],
  [/^#\/t\/([^/]+)\/r\/([^/]+)$/, screenForm],
  // înregistrare dintr-un subtabel, cu înregistrarea master
  [/^#\/t\/([^/]+)\/p\/([^/]+)\/r\/([^/]+)$/, (ctx, el, tid, pid, rid) => screenForm(ctx, el, tid, rid, pid)],
]);

db.requestPersist();
backup.startAuto(); // copia automată în Google Drive (dacă e pornită)

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW:', e));
}
