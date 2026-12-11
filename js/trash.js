// Coșul de gunoi: înregistrările, tabelele și colecțiile șterse se păstrează aici, de unde se pot restabili
// cu aceleași id-uri (legăturile, subformularele și valorile din alt tabel funcționează din nou).
// O intrare = o înregistrare (cu subtabelele și fișierele ei), un tabel (cu subtabelele) sau o colecție.
// Copiile de siguranță (fișiere, Google Drive) nu includ coșul: el stă doar în baza de pe telefon.
import * as db from './db.js';
import { h, icon, toast, confirmBox, sheet, alertBox, emptyState } from './ui.js';
import { go } from './nav.js';
import { invalidate } from './state.js';
import { uid, uniqueName, norm } from './format.js';
import { show, isEmpty } from './fields.js';
import { fmtSize, fmtShort } from './backup.js';
import { bioDisable } from './biometric.js';

const LS = 'colectii.cos';
export const KEEP_DAYS = [7, 30, 90, 0]; // 0 = niciodată
export const keepDays = () => { try { const d = JSON.parse(localStorage.getItem(LS) || '{}').days; return KEEP_DAYS.includes(d) ? d : 30; } catch { return 30; } };
export const setKeepDays = d => { try { localStorage.setItem(LS, JSON.stringify({ days: d })); } catch { /* ignorat */ } };
const zile = d => (d >= 20 ? `${d} de zile` : `${d} zile`);
const keepLabel = d => (d ? `după ${zile(d)}` : 'niciodată');

const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const SKIP = ['password', 'photo', 'signature', 'subtable'];
const fieldsOf = t => t.fields.map(f => ({ id: f.id, name: f.name, type: f.type }));
const sizeOf = x => new Blob([JSON.stringify({ ...x, files: x.files.map(f => ({ ...f, blob: null, thumb: null })) })]).size
  + x.files.reduce((s, f) => s + (f.blob?.size || 0) + (f.thumb?.size || 0), 0);

// Rezumatul înregistrării: primele valori din câmpurile afișate în listă (fără parole și imagini).
export function recSummary(t, rec) {
  const vals = [];
  for (const f of t.fields) {
    if (SKIP.includes(f.type) || f.showInList === false || isEmpty(rec.data?.[f.id])) continue;
    const s = show(f, rec.data[f.id]).replace(/\s+/g, ' ').trim();
    if (s) vals.push(s.length > 40 ? s.slice(0, 39) + '…' : s);
    if (vals.length === 3) break;
  }
  return vals.join(' · ') || '(înregistrare fără valori)';
}

function entry(kind, o, data) {
  return { id: uid(), kind, when: Date.now(), ...o, data, size: sizeOf(data) };
}

// ---- Mutarea în coș. Fiecare întoarce intrările făcute (pentru „Anulează”).
export async function trashRecords(t, ids) {
  const trees = await db.readRecTrees(ids);
  const tb = await db.getTabel(t.id);
  const cid = tb?.colectieId || t.colectieId || '';
  const entries = trees.map(x => entry('recs', {
    cid, tid: t.id, title: recSummary(t, x.recs[0]), tname: t.name, fields: fieldsOf(t),
  }, { recs: x.recs, files: x.files }));
  return db.trashMove(entries);
}
export async function trashTable(t) {
  const ids = await db.withSubtables(t.id);
  const tabele = [], recs = [], files = [];
  for (const id of ids) {
    const x = await db.getTabel(id);
    if (!x) continue;
    tabele.push(x);
    recs.push(...await db.listInreg(id));
    files.push(...await db.listFilesTable(id));
  }
  const c = await db.getColectie(t.colectieId);
  return db.trashMove([entry('table', { cid: t.colectieId, tid: t.id, title: t.name, cname: c?.name || '', n: recs.filter(r => r.tabelId === t.id).length, subs: tabele.length - 1 }, { tabele, recs, files })]);
}
export async function trashCollection(c) {
  const tabele = await db.listTabele(c.id), recs = [], files = [];
  for (const x of tabele) { recs.push(...await db.listInreg(x.id)); files.push(...await db.listFilesTable(x.id)); }
  return db.trashMove([entry('collection', { cid: c.id, title: c.name, nt: tabele.filter(x => !x.parentTid).length, n: recs.length }, { colectie: c, tabele, recs, files })]);
}

// „Anulează” din mesajul de după ștergere: intrările revin exact cum erau.
export async function undoTrash(entries) {
  await db.trashRestore(entries);
  invalidate();
}

// Ștergerea definitivă (la colecții se uită și amprenta salvată pentru parola principală).
async function purge(entries) {
  await db.deleteTrash(entries.map(e => e.id));
  for (const e of entries) if (e.kind === 'collection') await bioDisable(e.cid).catch(() => {});
}

// Golirea automată, la pornire: intrările mai vechi decât perioada aleasă.
export async function autoPurge(now = Date.now()) {
  const d = keepDays();
  if (!d) return 0;
  const old = (await db.listTrash()).filter(e => now - e.when > d * 864e5);
  if (old.length) await purge(old);
  return old.length;
}

// ---- Restabilirea, cu verificarea a ceea ce lipsește între timp. -> true dacă s-a restabilit
async function restoreOne(e, all) {
  const x = structuredClone(e.data);
  const more = [];
  if (e.kind === 'recs') {
    const root = x.recs[0];
    let tb = await db.getTabel(root.tabelId);
    if (!tb) {
      // tabelul e și el în coș: se restabilește întâi tabelul; altfel, alt tabel cu aceleași câmpuri
      const te = all.find(o => o.kind !== 'recs' && o.data.tabele?.some(z => z.id === root.tabelId));
      const cands = await sameFieldTables(e.fields.filter(f => f.type !== 'subtable' && !isEmpty(root.data?.[f.id])));
      const it = await sheet(`Tabelul „${e.tname}” a fost șters`, [
        te ? { label: te.kind === 'table' ? `Restabilește și tabelul „${te.title}”` : `Restabilește și colecția „${te.title}”`, icon: 'undo', value: te } : null,
        ...cands.map(c => ({ label: `Pune în „${c.t.name}”`, sub: c.cname, icon: 'table', value: c })),
        { label: 'Renunță', icon: 'x', value: null },
      ]);
      if (!it?.value) return false;
      if (it.value.kind) { if (!(await restoreOne(it.value, all))) return false; } else remap(x, e.fields, it.value.t);
      tb = await db.getTabel(x.recs[0].tabelId);
    }
    if (root.pid && !(await db.getInreg(root.pid))) {
      const pe = all.find(o => o.kind === 'recs' && o.data.recs.some(r => r.id === root.pid));
      if (!pe || !(await confirmBox(`Înregistrarea principală a acestui rând de subtabel („${pe.title}”) e și ea în coș. Le restabilești pe amândouă?`, 'Restabilește'))) {
        if (!pe) await alertBox('Înregistrarea principală a acestui rând de subtabel nu mai există, așa că rândul nu se mai poate restabili.', 'Coș de gunoi');
        return false;
      }
      more.push(pe);
    }
    // rândurile din subtabelele care nu mai există rămân în afară
    const tabs = new Set();
    for (const r of x.recs) if (r.tabelId !== tb?.id && !tabs.has(r.tabelId) && await db.getTabel(r.tabelId)) tabs.add(r.tabelId);
    const keep = r => r.tabelId === x.recs[0].tabelId || tabs.has(r.tabelId);
    x.files = x.files.filter(f => x.recs.some(r => r.id === f.recId && keep(r)));
    x.recs = x.recs.filter(keep);
  } else if (e.kind === 'table') {
    if (!(await db.getColectie(x.tabele[0].colectieId))) {
      const ce = all.find(o => o.kind === 'collection' && o.cid === x.tabele[0].colectieId);
      const cols = (await db.listColectii()).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
      const it = await sheet(`Colecția tabelului „${e.title}” a fost ștearsă`, [
        ce ? { label: `Restabilește colecția „${ce.title}”`, icon: 'undo', value: ce } : null,
        ...cols.map(c => ({ label: `Pune în „${c.name}”`, icon: 'db', value: c })),
        { label: 'Renunță', icon: 'x', value: null },
      ]);
      if (!it?.value) return false;
      if (it.value.kind) { if (!(await restoreOne(it.value, all))) return false; } else x.tabele.forEach(tb => { tb.colectieId = it.value.id; });
    }
    const names = (await db.listTabele(x.tabele[0].colectieId)).filter(z => !z.parentTid).map(z => z.name);
    x.tabele[0].name = uniqueName(x.tabele[0].name, names);
  } else {
    x.colectie.name = uniqueName(x.colectie.name, (await db.listColectii()).map(c => c.name));
  }
  await db.trashRestore([...more, { ...e, data: x }]);
  return true;
}

// Tabelele (din orice colecție) care au toate câmpurile date (același nume și tip): cele cu valori în înregistrare.
async function sameFieldTables(fields) {
  const out = [];
  for (const c of await db.listColectii()) {
    for (const t of await db.listTabele(c.id)) {
      if (t.parentTid) continue;
      const ok = fields.every(f => t.fields.some(g => norm(g.name) === norm(f.name) && g.type === f.type));
      if (ok) out.push({ t, cname: c.name });
    }
  }
  return out;
}
// Înregistrarea trece în alt tabel: valorile după numele câmpurilor (rândurile din subtabele nu se mută).
function remap(x, fields, t) {
  const map = {};
  for (const f of fields) map[f.id] = t.fields.find(g => norm(g.name) === norm(f.name) && g.type === f.type)?.id;
  const root = x.recs[0];
  const data = {};
  for (const [k, v] of Object.entries(root.data || {})) if (map[k]) data[map[k]] = v;
  x.recs = [{ ...root, tabelId: t.id, data }];
  x.files = x.files.filter(f => f.recId === root.id && map[f.fid]).map(f => ({ ...f, tabelId: t.id, fid: map[f.fid] }));
}

// ---- Ecranul „Coș de gunoi” (#/cos sau #/cos/<colecție>: doar ce ține de colecția aceea)
export async function screenCos(ctx, el, cid) {
  ctx.back = cid ? '#/c/' + cid : '#/';
  ctx.setTitle('Coș de gunoi');
  const col = cid ? await db.getColectie(cid) : null;
  let q = '';
  let sel = new Set();
  let all = [];
  const search = h('input', { type: 'search', placeholder: 'Caută în coș', 'aria-label': 'Caută în coș' });
  search.addEventListener('input', () => { q = search.value; draw(); });
  const info = h('div', { class: 'muted small tr-info' });
  const listEl = h('div', { class: 'tr-list' });
  const bar = h('div', { class: 'tr-bar', hidden: true });
  el.append(h('div', { class: 'searchbar' }, icon('search'), search), info, listEl, bar);
  if (cid) el.prepend(h('div', { class: 'tr-scope muted small' }, `Doar ce s-a șters din „${col?.name || 'colecție'}”. `,
    h('a', { href: '#/cos', onclick: e => { e.preventDefault(); go('#/cos'); } }, 'Tot coșul')));

  const settingsSheet = async () => {
    const d = keepDays();
    const it = await sheet('Golirea automată a coșului', KEEP_DAYS.map(k => ({ label: k ? `După ${zile(k)}` : 'Niciodată', value: k, on: k === d })));
    if (it) { setKeepDays(it.value); toast(it.value ? `Coșul se golește automat după ${zile(it.value)}` : 'Coșul nu se mai golește automat'); draw(); }
  };
  const emptyAll = async () => {
    const list = shown();
    if (!list.length) return;
    if (!(await confirmBox(`Golești coșul (${pl(list.length, 'element', 'elemente')})? Ce e în coș se șterge definitiv.`, 'Golește', true))) return;
    await purge(list);
    toast('Coșul a fost golit');
    load();
  };
  ctx.setActions([{ icon: 'more', label: 'Meniu', run: () => sheet('Coș de gunoi', [
    { label: 'Golește coșul', icon: 'trash', danger: true, run: emptyAll },
    { label: 'Golirea automată…', sub: keepLabel(keepDays()), icon: 'clock', run: settingsSheet },
  ]) }]);

  const mine = e => !cid || e.cid === cid;
  const hay = e => norm([e.title, e.tname, e.cname].filter(Boolean).join(' '));
  const shown = () => all.filter(mine).filter(e => !q.trim() || hay(e).includes(norm(q.trim())));
  const kindText = e => {
    if (e.kind === 'collection') return `Colecție · ${pl(e.nt, 'tabel', 'tabele')}, ${pl(e.n, 'înregistrare', 'înregistrări')}`;
    if (e.kind === 'table') return `Tabel${e.cname ? ' din „' + e.cname + '”' : ''} · ${pl(e.n, 'înregistrare', 'înregistrări')}${e.subs ? ', ' + pl(e.subs, 'subtabel', 'subtabele') : ''}`;
    const kids = e.data.recs.length - 1, nf = e.data.files.length;
    return [e.tname, kids ? pl(kids, 'rând în subtabele', 'rânduri în subtabele') : null, nf ? pl(nf, 'imagine', 'imagini') : null].filter(Boolean).join(' · ');
  };

  async function restore(list) {
    if (!list.length) return;
    let n = 0;
    // colecțiile întâi, apoi tabelele, apoi înregistrările (ca tot ce lipsește să existe deja)
    const order = { collection: 0, table: 1, recs: 2 };
    for (const e of [...list].sort((a, b) => order[a.kind] - order[b.kind])) {
      if (!(await db.getTrash(e.id))) { n++; continue; } // restabilit deja, împreună cu altul
      if (await restoreOne(e, await db.listTrash())) n++;
    }
    invalidate();
    if (n) toast(n === 1 ? 'Restabilit' : `${n} elemente restabilite`);
    sel = new Set();
    load();
  }
  async function remove(list) {
    if (!list.length) return;
    if (!(await confirmBox(list.length === 1 ? `Ștergi definitiv „${list[0].title}”? Nu se mai poate restabili.` : `Ștergi definitiv cele ${list.length} elemente? Nu se mai pot restabili.`, 'Șterge definitiv', true))) return;
    await purge(list);
    toast(list.length === 1 ? 'Șters definitiv' : `${list.length} elemente șterse definitiv`);
    sel = new Set();
    load();
  }
  const itemMenu = e => sheet(e.title, [
    { label: 'Restabilește', icon: 'undo', run: () => restore([e]) },
    { label: 'Șterge definitiv', icon: 'trash', danger: true, run: () => remove([e]) },
  ]);

  function draw() {
    const list = shown();
    const mineAll = all.filter(mine);
    const size = mineAll.reduce((s, e) => s + (e.size || 0), 0);
    const d = keepDays();
    info.textContent = mineAll.length
      ? `${pl(mineAll.length, 'element', 'elemente')} · ${fmtSize(size)} ocupați · golire automată ${keepLabel(d)}`
      : '';
    sel = new Set([...sel].filter(id => list.some(e => e.id === id)));
    listEl.replaceChildren(...(list.length ? list.map(e => {
      const on = sel.has(e.id);
      const chk = h('button', {
        type: 'button', class: 'chk' + (on ? ' on' : ''), role: 'checkbox', 'aria-checked': String(on), 'aria-label': 'Alege',
        onclick: ev => { ev.stopPropagation(); if (sel.has(e.id)) sel.delete(e.id); else sel.add(e.id); draw(); },
      }, on ? icon('check') : null);
      return h('div', { class: 'card tap tr-item' + (on ? ' sel' : ''), onclick: () => (sel.size ? chk.click() : itemMenu(e)) },
        chk,
        h('div', { class: 'card-ic' }, icon(e.kind === 'collection' ? 'db' : e.kind === 'table' ? 'table' : 'form')),
        h('div', { class: 'grow' }, h('div', { class: 'ttl' }, e.title), h('div', { class: 'sub' }, kindText(e)),
          h('div', { class: 'sub' }, 'șters ' + fmtShort(e.when))),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Opțiuni', onclick: ev => { ev.stopPropagation(); itemMenu(e); } }, icon('more')));
    }) : [emptyState(q.trim() ? 'Nimic găsit' : 'Coșul e gol', q.trim() ? '' : 'Ce ștergi (înregistrări, tabele, colecții) ajunge aici și se poate restabili.')]));
    bar.hidden = !sel.size;
    const picked = () => list.filter(e => sel.has(e.id));
    bar.replaceChildren(
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { sel = sel.size === list.length ? new Set() : new Set(list.map(e => e.id)); draw(); } }, sel.size === list.length ? 'Niciunul' : 'Toate'),
      h('span', { class: 'grow' }, `${sel.size} ales${sel.size === 1 ? '' : 'e'}`),
      h('button', { type: 'button', class: 'btn primary sm', onclick: () => restore(picked()) }, 'Restabilește'),
      h('button', { type: 'button', class: 'btn danger sm', onclick: () => remove(picked()) }, 'Șterge definitiv'));
    requestAnimationFrame(() => document.body.style.setProperty('--foot', (bar.hidden ? 0 : bar.offsetHeight) + 'px'));
  }
  async function load() {
    all = (await db.listTrash()).sort((a, b) => b.when - a.when);
    if (el.isConnected) draw();
  }
  await load();
}

// Numărul elementelor din coș (pentru meniuri).
export const trashCount = async (cid = null) => (await db.listTrash()).filter(e => !cid || e.cid === cid).length;
export const trashLabel = n => (n ? `Coș de gunoi (${n})` : 'Coș de gunoi');
