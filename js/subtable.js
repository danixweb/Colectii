// Subtabele: tabele interne legate de înregistrările unui tabel master.
// Master: câmp de tip „subtable” cu sub.tid = tabelul intern. Tabelul intern: parentTid = master, link = [{ pf, cf }]
// (câmpul master pf se copiază în câmpul copil cf). Înregistrare copil: pid = id-ul înregistrării master.
import * as db from './db.js';
import { h, icon } from './ui.js';
import { setSubRows, childRows, subTable, show, getVal, computeTotals, isEmpty } from './fields.js';
import { uid, uniqueName } from './format.js';
import { renderTotals } from './layout.js';

export const subFields = t => t.fields.filter(f => f.type === 'subtable' && f.sub?.tid);

// Încarcă înregistrările subtabelelor (pe toate nivelurile), ca valorile și formulele să se calculeze pe loc.
// cache = { tid, records } (tabelul deschis: se folosesc înregistrările din memorie).
export async function loadSubs(t, cache = null, seen = new Set()) {
  for (const f of subFields(t)) {
    if (seen.has(f.sub.tid)) continue;
    seen.add(f.sub.tid);
    const ct = await db.getTabel(f.sub.tid);
    if (!ct) continue;
    setSubRows(ct, cache && cache.tid === ct.id ? cache.records : await db.listInreg(ct.id));
    await loadSubs(ct, cache, seen);
  }
}

// Creează tabelul intern pentru un câmp Subtabel nou.
export async function createSubtable(t, fd) {
  const tabs = await db.listTabele(t.colectieId);
  const ct = {
    id: uid(), colectieId: t.colectieId, parentTid: t.id, link: [],
    name: uniqueName(fd.name, tabs.map(x => x.name)), order: 0, fields: [], autoNext: {}, created: Date.now(),
  };
  await db.saveTabel(ct);
  fd.sub.tid = ct.id;
  return ct;
}

// Câmpurile copilului arătate în subformular: cele alese în design, altfel primele 4 vizibile în listă.
export function subCols(f, ct) {
  const chosen = (f.sub?.cols || []).map(id => ct.fields.find(x => x.id === id)).filter(Boolean);
  if (chosen.length) return chosen;
  const vis = ct.fields.filter(x => x.showInList && !['photo', 'signature', 'password'].includes(x.type));
  return (vis.length ? vis : ct.fields).slice(0, 4);
}

// Valorile de legătură pentru o înregistrare copil nouă (din înregistrarea master).
export function linkValues(mt, mrec, ct) {
  const data = {};
  for (const { pf, cf } of ct.link || []) {
    const mf = mt.fields.find(x => x.id === pf);
    if (!mf || !ct.fields.some(x => x.id === cf)) continue;
    const v = getVal(mt, mrec, mf);
    if (!isEmpty(v)) data[cf] = structuredClone(v);
  }
  return data;
}

// După salvarea master-ului: câmpurile de legătură ale copiilor primesc valorile noi. Întoarce numărul actualizat.
export async function syncLinks(mt, mrec) {
  let n = 0;
  for (const f of subFields(mt)) {
    const ct = subTable(f.sub.tid) || await db.getTabel(f.sub.tid);
    if (!ct?.link?.length) continue;
    const want = linkValues(mt, mrec, ct);
    const kids = await db.listChildren(mrec.id, ct.id);
    const changed = [];
    for (const r of kids) {
      let ch = false;
      for (const { cf } of ct.link) {
        const nv = want[cf];
        if (JSON.stringify(r.data[cf] ?? null) === JSON.stringify(nv ?? null)) continue;
        if (nv === undefined) delete r.data[cf]; else r.data[cf] = nv;
        ch = true;
      }
      if (ch) { r.updated = Date.now(); changed.push(r); }
    }
    if (changed.length) { await db.saveInregMany(changed); n += changed.length; }
  }
  return n;
}

// Adresa formularului unei înregistrări (cu master-ul ei, la subtabele).
export const recHash = (t, rec) => (t.parentTid && rec.pid ? `#/t/${t.id}/p/${rec.pid}/r/${rec.id}` : `#/t/${t.id}/r/${rec.id}`);

// Subformularul din formularul master: înregistrările subtabelului ca rânduri compacte, totaluri, buton +.
// onOpen(id | 'new') deschide formularul copilului (master-ul se salvează înainte).
export function subform(f, mrec, { onOpen }) {
  const ct = subTable(f.sub.tid);
  if (!ct) return h('div', { class: 'muted small' }, 'Subtabelul nu mai există.');
  const rows = childRows(f, mrec) || [];
  const cols = subCols(f, ct);
  const tot = computeTotals(ct, rows);
  const grid = `--n: ${Math.max(cols.length, 1)}`;
  const line = r => h('button', { type: 'button', class: 'subrow', style: grid, onclick: () => onOpen(r.id) },
    cols.map((c, i) => {
      const s = show(c, getVal(ct, r, c));
      return h('span', { class: 'subc' + (i === 0 ? ' b' : '') }, s || '–');
    }),
    icon('right'));
  return h('div', { class: 'subform' },
    cols.length ? h('div', { class: 'subhead', style: grid }, cols.map(c => h('span', { class: 'subc' }, c.name)), h('span', { class: 'subsp' })) : null,
    rows.length ? h('div', { class: 'sublist' }, rows.map(line)) : h('div', { class: 'muted small subempty' }, ct.fields.length ? 'Nicio înregistrare.' : 'Subtabelul nu are încă câmpuri (Design).'),
    tot.length ? h('div', { class: 'subtot' }, renderTotals(tot)) : null,
    ct.fields.length ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => onOpen('new') }, icon('plus'), 'Adaugă în „' + f.name + '”') : null);
}
