// Referințe la tabele din orice colecție (sursa valorilor „din alt tabel”, a câmpurilor Alegere, a valorilor asociate).
// O referință: { tid, fid, cid, names: { col, tab, field } }. Id-urile sunt unice pe telefon, deci tid ajunge;
// numele servesc la regăsirea sursei când id-urile s-au schimbat (structură deschisă din fișier pe alt telefon).
import * as db from './db.js';
import { h } from './ui.js';
import { norm } from './format.js';

// Toate colecțiile cu tabelele lor: [{ c, tabs }] (ordonate după nume).
export async function allTables() {
  const cols = (await db.listColectii()).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  const out = [];
  for (const c of cols) out.push({ c, tabs: await db.listTabele(c.id) });
  return out;
}

// Caută un tabel după id, apoi după nume (colecție + tabel). all = rezultatul allTables() (opțional, pentru viteză).
export async function findTable(ref, all = null) {
  if (!ref?.tid && !ref?.names?.tab) return null;
  if (ref.tid) {
    const t = all ? all.flatMap(x => x.tabs).find(x => x.id === ref.tid) : await db.getTabel(ref.tid);
    if (t) return t;
  }
  const n = ref.names;
  if (!n?.tab) return null;
  all = all || await allTables();
  const cands = all.filter(x => !n.col || norm(x.c.name) === norm(n.col)).flatMap(x => x.tabs).filter(t => norm(t.name) === norm(n.tab));
  return cands[0] || null;
}

// Rezolvă o referință: { t, f } (f = câmpul sursă, după id sau nume) sau null.
export async function resolveRef(ref, all = null) {
  const t = await findTable(ref, all);
  if (!t) return null;
  const f = t.fields.find(x => x.id === ref.fid) || (ref.names?.field ? t.fields.find(x => norm(x.name) === norm(ref.names.field)) : null);
  return { t, f: f || null };
}

// Completează numele în referință (înainte de salvare), ca sursa să poată fi regăsită și după schimbarea id-urilor.
export async function fillRefNames(ref, all = null) {
  const r = await resolveRef(ref, all);
  if (!r) return ref;
  all = all || await allTables();
  const col = all.find(x => x.c.id === r.t.colectieId)?.c;
  ref.cid = r.t.colectieId;
  ref.tid = r.t.id;
  if (r.f) ref.fid = r.f.id;
  ref.names = { col: col?.name || '', tab: r.t.name, field: r.f?.name || '' };
  return ref;
}

// Numele afișat al unui tabel: „Tabel” în aceeași colecție, „Colecție › Tabel” din altă colecție.
export function tableLabel(t, curCid, all) {
  if (!t) return 'tabel șters';
  if (t.colectieId === curCid) return t.name;
  const c = all?.find(x => x.c.id === t.colectieId)?.c;
  return `${c?.name || '?'} › ${t.name}`;
}

// Lista de alegere a tabelului: colecția curentă prima, apoi celelalte, fiecare ca grup.
// exclude = id-ul tabelului care nu poate fi ales (tabelul însuși).
export function tableSelect(all, value, curCid, onchange, exclude = null) {
  const groups = all.slice().sort((a, b) => (b.c.id === curCid) - (a.c.id === curCid));
  return h('select', { onchange: e => onchange(e.target.value) },
    h('option', { value: '', selected: !value }, 'Alege tabelul…'),
    groups.map(({ c, tabs }) => {
      const list = tabs.filter(t => t.id !== exclude && !t.parentTid); // subtabelele nu sunt surse de valori
      if (!list.length) return null;
      return h('optgroup', { label: c.id === curCid ? `${c.name} (colecția curentă)` : c.name },
        list.map(t => h('option', { value: t.id, selected: t.id === value }, t.name)));
    }));
}

// Înregistrările tabelului sursă (pentru tabelul deschis se folosesc cele din memorie).
export async function sourceRecords(t, cache) {
  return cache && t.id === cache.tid ? cache.records : db.listInreg(t.id);
}
