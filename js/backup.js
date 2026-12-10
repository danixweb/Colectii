// Copii de siguranță în Google Drive: salvare (o colecție sau toate), restaurare, backup automat, setări.
// Fișierul este cel „complet” (structură + date + imagini; parolele rămân criptate): Nume.colectie.<data>.json.
import * as db from './db.js';
import * as gd from './gdrive.js';
import { h, toast, alertBox, confirmBox, sheet, modal, promptBox, swRow, fieldRow } from './ui.js';
import { go, render as rerender } from './nav.js';
import { invalidate } from './state.js';
import { safeFileName, pad } from './format.js';
import { exportCollection, createCollection, replaceCollection, hasStructure } from './serialize.js';

const LS = 'colectii.drive';
const DEF = { auto: false, hours: 24, keep: 5, last: {} };
export function settings() {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch { return { ...DEF }; }
}
const saveSettings = s => localStorage.setItem(LS, JSON.stringify(s));
export const lastBackup = cid => settings().last[cid]?.t || 0;

const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}`;
export const fmtWhen = t => {
  const d = new Date(t);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
// Scurt, pentru carduri: „azi 22:03”, „ieri 08:15”, „5 dec.”, „5 dec. 2025”.
const LUNI_S = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sep.', 'oct.', 'nov.', 'dec.'];
export function fmtShort(t, now = new Date()) {
  const d = new Date(t);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (diff === 0) return 'azi ' + hm;
  if (diff === 1) return 'ieri ' + hm;
  return `${d.getDate()} ${LUNI_S[d.getMonth()]}` + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
}
export const fmtSize = n => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Salvează colecția în Drive. opts: { onlyChanged } – nu încarcă dacă nu s-a schimbat nimic de la ultima copie;
// { interactive } – poate deschide fereastra Google; { onProgress }.
// -> { uploaded: bool, file, removed: număr de copii vechi șterse }
export async function backupCollection(c, { onlyChanged = false, interactive = true, onProgress } = {}) {
  const o = { interactive };
  const { json, nRec } = await exportCollection(c.id, { structure: true, data: true });
  const hash = await sha(JSON.stringify({ ...json, saved: '' }));
  const s = settings();
  if (onlyChanged && s.last[c.id]?.hash === hash) {
    s.last[c.id] = { ...s.last[c.id], checked: Date.now() };
    saveSettings(s);
    return { uploaded: false, removed: 0 };
  }
  const blob = new Blob([JSON.stringify(json)], { type: 'application/json' });
  const file = await gd.upload(`${safeFileName(c.name)}.colectie.${stamp()}.json`, blob, {
    colectii: 'backup', cid: c.id, cname: String(c.name).slice(0, 60), nrec: String(nRec),
  }, { onProgress, ...o });
  // se păstrează doar ultimele N copii ale colecției
  let removed = 0;
  const keep = Math.max(1, Number(s.keep) || 5);
  const old = (await gd.listFiles({ colectii: 'backup', cid: c.id }, o)).filter(f => f.id !== file.id).slice(keep - 1);
  for (const f of old) { try { await gd.removeFile(f.id, o); removed++; } catch { /* rămâne pentru data viitoare */ } }
  const s2 = settings();
  s2.last[c.id] = { t: Date.now(), checked: Date.now(), hash };
  saveSettings(s2);
  return { uploaded: true, file, removed };
}

const fail = e => alertBox(e?.message || String(e), 'Google Drive');

// Indicator de progres (nu blochează aplicația).
function progress(label) {
  const bar = h('i');
  const el = h('div', { class: 'drive-prog', role: 'status' }, h('span', {}, label), h('b', {}, bar));
  document.body.append(el);
  return {
    set: (f, l) => { bar.style.width = Math.round(f * 100) + '%'; if (l) el.firstChild.textContent = l; },
    done: () => el.remove(),
  };
}

export async function saveToDrive(c) {
  if (!(await ensureConfigured())) return;
  const p = progress(`Salvez „${c.name}” în Drive…`);
  try {
    const r = await backupCollection(c, { onProgress: f => p.set(f) });
    toast(`„${c.name}” a fost salvată în Google Drive` + (r.removed ? ` (${r.removed} ${r.removed === 1 ? 'copie veche ștearsă' : 'copii vechi șterse'})` : ''));
    if (location.hash === '#/' || location.hash === '') rerender();
  } catch (e) { fail(e); } finally { p.done(); }
}

export async function saveAllToDrive() {
  if (!(await ensureConfigured())) return;
  const cols = await db.listColectii();
  if (!cols.length) return alertBox('Nu există nicio colecție de salvat.');
  const p = progress('Salvez în Drive…');
  let n = 0;
  try {
    for (const [i, c] of cols.entries()) {
      p.set(i / cols.length, `Salvez „${c.name}” (${i + 1}/${cols.length})…`);
      await backupCollection(c, { onProgress: f => p.set((i + f) / cols.length) });
      n++;
    }
    toast(`${n} ${n === 1 ? 'colecție salvată' : 'colecții salvate'} în Google Drive`);
  } catch (e) {
    fail(n ? `${e.message}\n\nAu fost salvate ${n} din ${cols.length} colecții.` : e);
  } finally { p.done(); rerender(); }
}

// Restaurare: lista copiilor (toate sau doar ale colecției cid) -> colecție nouă sau înlocuirea celei existente.
export async function restoreFromDrive(cid = null) {
  if (!(await ensureConfigured())) return;
  let files;
  const p = progress('Caut copiile din Drive…');
  try { files = await gd.listFiles(cid ? { colectii: 'backup', cid } : { colectii: 'backup' }); }
  catch (e) { return fail(e); } finally { p.done(); }
  if (!files.length) return alertBox(cid ? 'Nu există copii ale acestei colecții în Google Drive.' : `Nu există copii în Google Drive (dosarul „${gd.FOLDER}”).`, 'Google Drive');
  const cols = await db.listColectii();
  const f = (await sheet(cid ? 'Copiile colecției din Drive' : 'Copiile din Google Drive', files.map(f => ({
    label: `${f.appProperties?.cname || f.name} · ${fmtWhen(Date.parse(f.createdTime))} · ${fmtSize(Number(f.size) || 0)}`
      + (f.appProperties?.nrec ? ` · ${f.appProperties.nrec} înreg.` : ''),
    icon: 'db', value: f,
  }))))?.value;
  if (!f) return;
  const local = cols.find(c => c.id === (cid || f.appProperties?.cid));
  const act = (await sheet(`${f.appProperties?.cname || f.name} · ${fmtWhen(Date.parse(f.createdTime))}`, [
    { label: 'Restaurează ca colecție nouă', icon: 'plus', value: 'new' },
    local ? { label: `Înlocuiește colecția „${local.name}”`, icon: 'warn', value: 'replace', danger: true } : null,
    { label: 'Șterge copia din Drive', icon: 'trash', value: 'delete', danger: true },
  ]))?.value;
  if (!act) return;
  if (act === 'delete') {
    if (!(await confirmBox('Ștergi această copie din Google Drive?', 'Șterge', true))) return;
    try { await gd.removeFile(f.id); toast('Copia a fost ștearsă din Drive'); } catch (e) { fail(e); }
    return;
  }
  if (act === 'replace' && !(await confirmBox(`Toate tabelele și înregistrările din „${local.name}” vor fi înlocuite cu cele din copia din ${fmtWhen(Date.parse(f.createdTime))}. Continui?`, 'Înlocuiește', true))) return;
  const pr = progress('Descarc copia…');
  let j;
  try { j = JSON.parse(await gd.downloadText(f.id)); }
  catch (e) { pr.done(); return fail(e instanceof SyntaxError ? 'Fișierul din Drive nu este un fișier JSON valid.' : e); }
  if (!hasStructure(j)) { pr.done(); return alertBox('Fișierul din Drive nu conține o colecție.'); }
  try {
    pr.set(0.6, 'Restaurez…');
    const { c, nRec } = act === 'replace' ? await replaceCollection(j, local.id) : await createCollection(j);
    invalidate();
    toast(`Colecția „${c.name}” a fost restaurată (${nRec} înregistrări)`);
    if (location.hash === '#/c/' + c.id) rerender(); else go('#/c/' + c.id);
  } catch (e) { fail(e); } finally { pr.done(); }
}

// ---- Backup automat: la pornire (și periodic), dacă au trecut X ore și ceva s-a schimbat; doar online.
// Fără token Google în memorie (după repornirea aplicației) se afișează un buton în ecranul Colecții.
const due = (s, cid) => Date.now() - Math.max(s.last[cid]?.t || 0, s.last[cid]?.checked || 0) >= (Number(s.hours) || 24) * 3600e3;
let running = false;
export let autoPending = false;

export async function autoBackup({ interactive = false } = {}) {
  const s = settings();
  if (!s.auto || running || !gd.isConfigured() || !navigator.onLine) return null;
  const cols = (await db.listColectii()).filter(c => due(s, c.id));
  if (!cols.length) { autoPending = false; return { n: 0 }; }
  if (!interactive && !gd.hasToken()) { autoPending = true; return null; }
  running = true;
  let n = 0;
  try {
    for (const c of cols) if ((await backupCollection(c, { onlyChanged: true, interactive })).uploaded) n++;
    autoPending = false;
    if (n) toast(`Copie automată în Drive: ${n} ${n === 1 ? 'colecție' : 'colecții'}`);
    return { n };
  } catch (e) {
    if (interactive) fail(e); else if (e.code !== 'offline') autoPending = true;
    return null;
  } finally { running = false; }
}

// Bandă în ecranul Colecții când backup-ul automat așteaptă conectarea la Google.
export function autoBanner() {
  if (!autoPending || !settings().auto) return null;
  return h('div', { class: 'infobox drive-banner' },
    h('span', { class: 'grow' }, 'Copia automată în Google Drive așteaptă conectarea.'),
    h('button', { type: 'button', class: 'btn primary', onclick: async () => { await autoBackup({ interactive: true }); rerender(); } }, 'Salvează acum'));
}

export function startAuto() {
  const run = () => autoBackup().then(() => { if (autoPending && (location.hash === '#/' || location.hash === '')) rerender(); });
  setTimeout(run, 3000);
  setInterval(run, 30 * 60e3);
  window.addEventListener('online', run);
}

// ---- Configurare și meniu
const GUIDE = 'Pentru salvarea în Google Drive aplicația are nevoie de un Client ID Google (se creează o singură dată, gratuit):\n\n'
  + '1. console.cloud.google.com → proiect nou.\n2. „APIs & Services” → „Library” → activează „Google Drive API”.\n'
  + '3. „OAuth consent screen” → tip External, completează numele aplicației și emailul; la „Test users” adaugă contul tău Google.\n'
  + '4. „Credentials” → „Create credentials” → „OAuth client ID” → tip „Web application”; la „Authorized JavaScript origins” adaugă https://danixweb.github.io.\n'
  + '5. Copiază Client ID-ul (…apps.googleusercontent.com) și pune-l în „Client ID” de aici.\n\n'
  + 'Aplicația folosește permisiunea „drive.file”: vede doar fișierele create de ea, în dosarul „' + gd.FOLDER + '”.';

async function ensureConfigured() {
  if (gd.isConfigured()) return true;
  await alertBox(GUIDE, 'Configurare Google Drive');
  return askClientId();
}
async function askClientId() {
  const v = await promptBox('Client ID Google', gd.clientId(), { placeholder: '….apps.googleusercontent.com', okLabel: 'Salvează' });
  if (v == null) return false;
  if (!/\.apps\.googleusercontent\.com$/.test(v)) { await alertBox('Client ID-ul trebuie să se termine cu „.apps.googleusercontent.com”.'); return false; }
  gd.setClientId(v);
  toast('Client ID salvat');
  return true;
}

export function driveSettings() {
  const s = settings();
  const sel = (key, opts) => {
    const el = h('select', { onchange: () => { s[key] = Number(el.value); } }, opts.map(([v, l]) => h('option', { value: v, selected: Number(s[key]) === v }, l)));
    return el;
  };
  const body = h('div', { class: 'stack drive-set' },
    h('p', { class: 'muted' }, gd.isConfigured()
      ? (gd.hasToken() ? 'Conectat la Google Drive.' : gd.wasConnected() ? 'Conectarea se reface la prima salvare.' : 'Neconectat: conectarea se face la prima salvare.')
      : 'Google Drive nu este configurat (lipsește Client ID-ul).'),
    swRow('Copie automată (doar dacă s-a schimbat ceva)', s, 'auto'),
    fieldRow('La fiecare', sel('hours', [[6, '6 ore'], [12, '12 ore'], [24, 'zi'], [72, '3 zile'], [168, 'săptămână']])),
    fieldRow('Copii păstrate pe colecție', sel('keep', [[1, '1'], [3, '3'], [5, '5'], [10, '10'], [20, '20']])),
    h('div', { class: 'row-btns' },
      h('button', { type: 'button', class: 'btn ghost', onclick: () => askClientId() }, 'Client ID…'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => alertBox(GUIDE, 'Configurare Google Drive') }, 'Ghid'),
      gd.wasConnected() || gd.hasToken() ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { gd.disconnect(); toast('Deconectat de la Google Drive'); } }, 'Deconectează') : null));
  return modal({
    title: 'Setări Google Drive', body,
    buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Salvează', value: true, cls: 'primary' }],
  }).then(ok => {
    if (!ok) return;
    const cur = settings();
    saveSettings({ ...cur, auto: s.auto, hours: s.hours, keep: s.keep });
    toast('Setările au fost salvate');
    if (s.auto) autoBackup();
  });
}

export function driveMenu() {
  return sheet('Google Drive', [
    { label: 'Salvează toate colecțiile în Drive', icon: 'upload', run: saveAllToDrive },
    { label: 'Restaurează din Drive…', icon: 'download', run: () => restoreFromDrive() },
    { label: 'Setări Google Drive…', icon: 'settings', run: driveSettings },
  ]);
}
