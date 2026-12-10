// Salvare / deschidere: structura colecției și datele colecției, în fișiere JSON separate.
import * as db from './db.js';
import { toast, alertBox, confirmBox, choose, download, pickFile } from './ui.js';
import { go, render as rerender } from './nav.js';
import { invalidate } from './state.js';
import { normField, remapLookups } from './fields.js';
import { allTables, fillRefNames } from './tableref.js';
import { uid, norm, safeFileName, todayISO, uniqueName } from './format.js';

const F_STRUCT = 'colectii-structura';
const F_DATA = 'colectii-date';
const VERSION = 1;

export async function saveStructure(c) {
  const tabs = await db.listTabele(c.id);
  // sursele „din alt tabel” primesc numele colecției / tabelului / câmpului, ca să fie regăsite pe alt telefon
  const all = await allTables();
  for (const t of tabs) for (const f of t.fields) if (f.lookup?.on) await fillRefNames(f.lookup, all);
  const out = {
    format: F_STRUCT, version: VERSION, saved: new Date().toISOString(),
    colectie: { id: c.id, name: c.name },
    tabele: tabs.map(t => ({ id: t.id, name: t.name, order: t.order, fields: t.fields, ...(t.shareTpl?.length ? { shareTpl: t.shareTpl } : {}) })),
  };
  download(`${safeFileName(c.name)}.structura.json`, JSON.stringify(out, null, 1));
  toast('Structura a fost salvată');
}

export async function saveData(c) {
  const tabs = await db.listTabele(c.id);
  const tabele = [];
  let n = 0;
  for (const t of tabs) {
    const recs = (await db.listInreg(t.id)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    n += recs.length;
    tabele.push({
      id: t.id, name: t.name,
      fields: t.fields.map(f => ({ id: f.id, name: f.name, type: f.type })),
      autoNext: t.autoNext || {},
      records: recs.map(({ id, data, seq, created, updated }) => ({ id, data, seq, created, updated })),
    });
  }
  const out = { format: F_DATA, version: VERSION, saved: new Date().toISOString(), colectie: { id: c.id, name: c.name }, tabele };
  download(`${safeFileName(c.name)}.date.${todayISO()}.json`, JSON.stringify(out));
  toast(`Datele au fost salvate (${n} înregistrări)`);
}

async function readJson() {
  const f = await pickFile('.json,application/json');
  if (!f) return null;
  try { return JSON.parse(await f.text()); }
  catch { await alertBox('Fișierul nu este un fișier JSON valid.'); return null; }
}

export async function openStructure() {
  const j = await readJson();
  if (!j) return;
  if (j.format !== F_STRUCT) {
    return alertBox(j.format === F_DATA
      ? 'Acesta este un fișier de date. Folosește „Deschide date…”.'
      : 'Fișierul nu conține structura unei colecții.');
  }
  const existing = await db.listColectii();
  const c = { id: uid(), name: uniqueName(j.colectie?.name || 'Colecție', existing.map(x => x.name)), created: Date.now() };
  await db.saveColectie(c);
  const idMap = {};
  const tabs = (j.tabele || []).map((t, i) => {
    const nt = {
      id: uid(), colectieId: c.id, name: t.name || `Tabel ${i + 1}`, order: i,
      fields: (t.fields || []).map(normField), autoNext: {}, created: Date.now(),
    };
    // șablonul de partajare (id-uri de câmpuri; valorile asociate sunt „idCâmp>idCâmpSursă”)
    if (Array.isArray(t.shareTpl)) nt.shareTpl = t.shareTpl.filter(x => typeof x === 'string');
    if (t.id) idMap[t.id] = nt.id;
    return nt;
  });
  remapLookups(tabs, idMap);
  for (const t of tabs) await db.saveTabel(t);
  toast('Structura a fost deschisă');
  go('#/c/' + c.id);
}

export async function openData(targetCid) {
  const j = await readJson();
  if (!j) return;
  if (j.format !== F_DATA) {
    return alertBox(j.format === F_STRUCT
      ? 'Acesta este un fișier de structură. Folosește „Deschide structură…”.'
      : 'Fișierul nu conține datele unei colecții.');
  }
  const cols = await db.listColectii();
  if (!cols.length) return alertBox('Nu există nicio colecție. Deschide întâi structura colecției.');
  let target = targetCid ? cols.find(c => c.id === targetCid) : null;
  if (!target) {
    target = await choose('În ce colecție încarc datele?', cols.map(c => ({
      label: c.name + (c.id === j.colectie?.id || norm(c.name) === norm(j.colectie?.name) ? '  (potrivită)' : ''),
      icon: 'db', value: c,
    })));
    if (!target) return;
  }
  const mode = await choose(`Date din „${j.colectie?.name || '?'}” → „${target.name}”`, [
    { label: 'Adaugă la datele existente', icon: 'plus', value: 'add' },
    { label: 'Înlocuiește datele existente', icon: 'warn', value: 'replace', danger: true },
  ]);
  if (!mode) return;
  if (mode === 'replace' && !(await confirmBox('Înregistrările existente din tabelele găsite în fișier vor fi șterse. Continui?', 'Înlocuiește', true))) return;

  const tabs = await db.listTabele(target.id);
  let nT = 0, nR = 0;
  const skipped = [];
  for (const ft of j.tabele || []) {
    const t = tabs.find(x => x.id === ft.id) || tabs.find(x => norm(x.name) === norm(ft.name));
    if (!t) { skipped.push(ft.name); continue; }
    const map = {};
    for (const ff of ft.fields || []) {
      const tf = t.fields.find(x => x.id === ff.id) || t.fields.find(x => norm(x.name) === norm(ff.name));
      if (tf) map[ff.id] = tf.id;
    }
    const existing = mode === 'add' ? await db.listInreg(t.id) : [];
    let seq = existing.reduce((m, r) => Math.max(m, r.seq || 0), 0);
    const recs = (ft.records || []).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(r => {
      const data = {};
      for (const [k, v] of Object.entries(r.data || {})) if (map[k]) data[map[k]] = v;
      return { id: uid(), tabelId: t.id, data, seq: ++seq, created: r.created || Date.now(), updated: r.updated || Date.now() };
    });
    if (mode === 'replace') await db.replaceInreg(t.id, recs);
    else await db.saveInregMany(recs);
    const all = existing.concat(recs);
    t.autoNext = t.autoNext || {};
    for (const f of t.fields.filter(x => x.type === 'autonumber')) {
      t.autoNext[f.id] = all.reduce((m, r) => Math.max(m, Number(r.data[f.id]) || 0), 0) + 1;
    }
    await db.saveTabel(t);
    nT++;
    nR += recs.length;
  }
  invalidate();
  await alertBox(`Au fost încărcate ${nR} înregistrări în ${nT} ${nT === 1 ? 'tabel' : 'tabele'}.`
    + (skipped.length ? `\nTabele din fișier care nu există în colecție: ${skipped.join(', ')}.` : ''), 'Date încărcate');
  if (location.hash === '#/c/' + target.id) rerender(); else go('#/c/' + target.id);
}
