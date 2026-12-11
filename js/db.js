// Strat de acces la IndexedDB.
// Stores: colectii {id, name, created}
//         tabele {id, colectieId, name, order, fields[], autoNext{}, created}
//         inregistrari {id, tabelId, pid?, data{fieldId: valoare}, seq, created, updated}  (pid = înregistrarea master, la subtabele; versiunea 3)
//         fisiere {id, tabelId, recId, fid, blob, mime, w, h, thumb, created}  (imagini; versiunea 2)
//         cos {id, kind: 'recs' | 'table' | 'collection', when, cid, tid, title, summary, size, fields?,
//              data: { colectie?, tabele?, recs, files }}  (coșul de gunoi; versiunea 4)

import { normTable, normColectie } from './fields.js';

const DB_NAME = 'colectii-app';
const DB_VER = 4;
let dbp = null;

function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = e => {
        const d = r.result;
        if (e.oldVersion < 1) {
          d.createObjectStore('colectii', { keyPath: 'id' });
          d.createObjectStore('tabele', { keyPath: 'id' }).createIndex('colectie', 'colectieId');
          d.createObjectStore('inregistrari', { keyPath: 'id' }).createIndex('tabel', 'tabelId');
        }
        if (e.oldVersion < 2) {
          const f = d.createObjectStore('fisiere', { keyPath: 'id' });
          f.createIndex('tabel', 'tabelId');
          f.createIndex('rec', 'recId');
        }
        // subtabele: înregistrările copil se găsesc după înregistrarea master
        if (e.oldVersion < 3) r.transaction.objectStore('inregistrari').createIndex('parent', 'pid');
        // coșul de gunoi: ce s-a șters, de restabilit
        if (e.oldVersion < 4) d.createObjectStore('cos', { keyPath: 'id' });
      };
      r.onsuccess = () => {
        const d = r.result;
        // altă filă cu o versiune nouă a aplicației cere actualizarea bazei: eliberăm conexiunea
        d.onversionchange = () => { d.close(); dbp = null; };
        res(d);
      };
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function ro(store, fn) {
  const d = await open();
  return reqP(fn(d.transaction(store).objectStore(store)));
}

// Tranzacție de scriere; se rezolvă când tranzacția este finalizată (date scrise pe disc).
async function wtx(stores, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(stores, 'readwrite');
    let out;
    try { out = fn(t); } catch (e) { t.abort(); rej(e); return; }
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Tranzacție anulată'));
  });
}

function deleteByIndex(store, index, key, after) {
  const r = store.index(index).getAllKeys(key);
  r.onsuccess = () => { r.result.forEach(k => store.delete(k)); after?.(); };
}

// ---- Colecții
// La citire, colecțiile și tabelele se completează cu proprietățile lipsă (date create de versiuni mai vechi).
export const listColectii = () => ro('colectii', s => s.getAll()).then(a => a.map(normColectie));
export const getColectie = id => ro('colectii', s => s.get(id)).then(normColectie);
export const saveColectie = c => wtx(['colectii'], t => { t.objectStore('colectii').put(c); return c; });
export async function deleteColectie(id) {
  const tabs = await listTabele(id);
  return wtx(['colectii', 'tabele', 'inregistrari', 'fisiere'], t => {
    t.objectStore('colectii').delete(id);
    for (const x of tabs) {
      t.objectStore('tabele').delete(x.id);
      deleteByIndex(t.objectStore('inregistrari'), 'tabel', x.id);
      deleteByIndex(t.objectStore('fisiere'), 'tabel', x.id);
    }
  });
}

// ---- Tabele
export const listTabele = cid =>
  ro('tabele', s => s.index('colectie').getAll(cid)).then(a => a.map(normTable).sort((x, y) => (x.order ?? 0) - (y.order ?? 0)));
export const getTabel = id => ro('tabele', s => s.get(id)).then(normTable);
export const saveTabel = x => wtx(['tabele'], t => { t.objectStore('tabele').put(x); return x; });
// Șterge tabelul cu înregistrările și fișierele lui, împreună cu subtabelele lui (pe toate nivelurile).
export async function deleteTabel(id) {
  const ids = await withSubtables(id);
  return wtx(['tabele', 'inregistrari', 'fisiere'], t => {
    for (const x of ids) {
      t.objectStore('tabele').delete(x);
      deleteByIndex(t.objectStore('inregistrari'), 'tabel', x);
      deleteByIndex(t.objectStore('fisiere'), 'tabel', x);
    }
  });
}
// Id-ul tabelului și ale subtabelelor lui, pe toate nivelurile.
export async function withSubtables(id) {
  const tb = await getTabel(id);
  const all = tb ? await listTabele(tb.colectieId) : [];
  const ids = [id];
  for (let i = 0; i < ids.length; i++) for (const x of all) if (x.parentTid === ids[i] && !ids.includes(x.id)) ids.push(x.id);
  return ids;
}

// ---- Înregistrări
export const listInreg = tid => ro('inregistrari', s => s.index('tabel').getAll(tid));
export const countInreg = tid => ro('inregistrari', s => s.index('tabel').count(tid));
export const getInreg = id => ro('inregistrari', s => s.get(id));
// Înregistrările copil ale unei înregistrări master (dintr-un subtabel sau din toate).
export const listChildren = (pid, tid = null) => ro('inregistrari', s => s.index('parent').getAll(pid)).then(a => (tid ? a.filter(r => r.tabelId === tid) : a));
// Numărul înregistrărilor din subtabele (pe toate nivelurile) pentru înregistrările date.
export async function countChildren(ids) {
  const d = await open();
  const ix = d.transaction('inregistrari').objectStore('inregistrari').index('parent');
  return new Promise(res => {
    let n = 0, pending = 0;
    const seen = new Set();
    const visit = id => {
      if (seen.has(id)) return;
      seen.add(id);
      pending++;
      const q = ix.getAllKeys(id);
      q.onsuccess = () => { n += q.result.length; q.result.forEach(visit); if (--pending === 0) res(n); };
      q.onerror = () => { if (--pending === 0) res(n); };
    };
    ids.forEach(visit);
    if (!pending) res(0);
  });
}
export const saveInreg = r => wtx(['inregistrari'], t => { t.objectStore('inregistrari').put(r); return r; });
export const saveInregMany = arr => wtx(['inregistrari'], t => {
  const s = t.objectStore('inregistrari');
  arr.forEach(r => s.put(r));
});
// Ștergerea unei înregistrări șterge și fișierele ei (imagini) și înregistrările ei din subtabele
// (pe toate nivelurile), în aceeași tranzacție.
export const deleteInreg = id => deleteInregMany([id]);
// Întoarce ce s-a șters ({ recs, files }), pentru „Anulează” (restoreDeleted).
export const deleteInregMany = ids => wtx(['inregistrari', 'fisiere'], t => {
  const s = t.objectStore('inregistrari'), fs = t.objectStore('fisiere');
  const seen = new Set();
  const snap = { recs: [], files: [] };
  const del = id => {
    if (seen.has(id)) return;
    seen.add(id);
    const g = s.get(id);
    g.onsuccess = () => { if (g.result) snap.recs.push(g.result); };
    const fq = fs.index('rec').getAll(id);
    fq.onsuccess = () => snap.files.push(...fq.result);
    s.delete(id);
    deleteByIndex(fs, 'rec', id);
    const q = s.index('parent').getAllKeys(id);
    q.onsuccess = () => q.result.forEach(del);
  };
  ids.forEach(del);
  return snap;
});
// Pune înapoi înregistrările și fișierele șterse (rezultatul lui deleteInregMany).
export const restoreDeleted = snap => wtx(['inregistrari', 'fisiere'], t => {
  const s = t.objectStore('inregistrari'), fs = t.objectStore('fisiere');
  snap.recs.forEach(r => s.put(r));
  snap.files.forEach(f => fs.put(f));
  return snap.recs.length;
});
// Înlocuiește toate înregistrările unui tabel (fișierele vechi ale tabelului se șterg).
export const replaceInreg = (tid, recs) => wtx(['inregistrari', 'fisiere'], t => {
  const s = t.objectStore('inregistrari');
  deleteByIndex(t.objectStore('fisiere'), 'tabel', tid);
  deleteByIndex(s, 'tabel', tid, () => recs.forEach(r => s.put(r)));
});

// ---- Coșul de gunoi
// Înregistrările date, fiecare cu înregistrările ei din subtabele (pe toate nivelurile) și cu fișierele lor:
// -> [{ recs: [rădăcina, ...copiii], files }], în ordinea id-urilor date (cele inexistente lipsesc).
export async function readRecTrees(ids) {
  const d = await open();
  const t = d.transaction(['inregistrari', 'fisiere']);
  const s = t.objectStore('inregistrari'), fs = t.objectStore('fisiere');
  const trees = ids.map(() => ({ recs: [], files: [] }));
  const seen = new Set();
  const visit = (id, tree, root) => {
    if (seen.has(id)) return;
    seen.add(id);
    const g = s.get(id);
    g.onsuccess = () => { if (g.result) { if (root) tree.recs.unshift(g.result); else tree.recs.push(g.result); } };
    const fq = fs.index('rec').getAll(id);
    fq.onsuccess = () => tree.files.push(...fq.result);
    const q = s.index('parent').getAllKeys(id);
    q.onsuccess = () => q.result.forEach(k => visit(k, tree, false));
  };
  ids.forEach((id, i) => visit(id, trees[i], true));
  return new Promise((res, rej) => {
    t.oncomplete = () => res(trees.filter((x, i) => x.recs[0]?.id === ids[i]));
    t.onerror = () => rej(t.error);
  });
}
const TRASH_STORES = ['colectii', 'tabele', 'inregistrari', 'fisiere', 'cos'];
// Mută în coș: șterge ce conține fiecare intrare (colecția, tabelele, înregistrările, fișierele) și păstrează intrarea.
export const trashMove = entries => wtx(TRASH_STORES, t => {
  for (const e of entries) {
    const x = e.data;
    if (x.colectie) t.objectStore('colectii').delete(x.colectie.id);
    (x.tabele || []).forEach(tb => t.objectStore('tabele').delete(tb.id));
    x.recs.forEach(r => t.objectStore('inregistrari').delete(r.id));
    x.files.forEach(f => t.objectStore('fisiere').delete(f.id));
    t.objectStore('cos').put(e);
  }
  return entries;
});
// Pune înapoi ce conțin intrările (cu aceleași id-uri) și le scoate din coș.
export const trashRestore = entries => wtx(TRASH_STORES, t => {
  for (const e of entries) {
    const x = e.data;
    if (x.colectie) t.objectStore('colectii').put(x.colectie);
    (x.tabele || []).forEach(tb => t.objectStore('tabele').put(tb));
    x.recs.forEach(r => t.objectStore('inregistrari').put(r));
    x.files.forEach(f => t.objectStore('fisiere').put(f));
    t.objectStore('cos').delete(e.id);
  }
  return entries.length;
});
export const listTrash = () => ro('cos', s => s.getAll());
export const getTrash = id => ro('cos', s => s.get(id));
export const deleteTrash = ids => wtx(['cos'], t => { const s = t.objectStore('cos'); ids.forEach(id => s.delete(id)); });

// ---- Fișiere (imagini păstrate ca Blob, separat de înregistrări)
export const saveFile = f => wtx(['fisiere'], t => { t.objectStore('fisiere').put(f); return f; });
export const saveFiles = arr => wtx(['fisiere'], t => { const s = t.objectStore('fisiere'); arr.forEach(f => s.put(f)); });
export const getFile = id => ro('fisiere', s => s.get(id));
export const listFilesRec = recId => ro('fisiere', s => s.index('rec').getAll(recId));
export const listFilesTable = tid => ro('fisiere', s => s.index('tabel').getAll(tid));
export const deleteFiles = ids => wtx(['fisiere'], t => { const s = t.objectStore('fisiere'); ids.forEach(id => s.delete(id)); });

export async function requestPersist() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch { /* ignorat */ }
  return false;
}
