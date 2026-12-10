// Strat de acces la IndexedDB.
// Stores: colectii {id, name, created}
//         tabele {id, colectieId, name, order, fields[], autoNext{}, created}
//         inregistrari {id, tabelId, data{fieldId: valoare}, seq, created, updated}

const DB_NAME = 'colectii-app';
const DB_VER = 1;
let dbp = null;

function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('colectii', { keyPath: 'id' });
        d.createObjectStore('tabele', { keyPath: 'id' }).createIndex('colectie', 'colectieId');
        d.createObjectStore('inregistrari', { keyPath: 'id' }).createIndex('tabel', 'tabelId');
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
export const listColectii = () => ro('colectii', s => s.getAll());
export const getColectie = id => ro('colectii', s => s.get(id));
export const saveColectie = c => wtx(['colectii'], t => { t.objectStore('colectii').put(c); return c; });
export async function deleteColectie(id) {
  const tabs = await listTabele(id);
  return wtx(['colectii', 'tabele', 'inregistrari'], t => {
    t.objectStore('colectii').delete(id);
    for (const x of tabs) {
      t.objectStore('tabele').delete(x.id);
      deleteByIndex(t.objectStore('inregistrari'), 'tabel', x.id);
    }
  });
}

// ---- Tabele
export const listTabele = cid =>
  ro('tabele', s => s.index('colectie').getAll(cid)).then(a => a.sort((x, y) => (x.order ?? 0) - (y.order ?? 0)));
export const getTabel = id => ro('tabele', s => s.get(id));
export const saveTabel = x => wtx(['tabele'], t => { t.objectStore('tabele').put(x); return x; });
export const deleteTabel = id => wtx(['tabele', 'inregistrari'], t => {
  t.objectStore('tabele').delete(id);
  deleteByIndex(t.objectStore('inregistrari'), 'tabel', id);
});

// ---- Înregistrări
export const listInreg = tid => ro('inregistrari', s => s.index('tabel').getAll(tid));
export const countInreg = tid => ro('inregistrari', s => s.index('tabel').count(tid));
export const saveInreg = r => wtx(['inregistrari'], t => { t.objectStore('inregistrari').put(r); return r; });
export const saveInregMany = arr => wtx(['inregistrari'], t => {
  const s = t.objectStore('inregistrari');
  arr.forEach(r => s.put(r));
});
export const deleteInreg = id => wtx(['inregistrari'], t => { t.objectStore('inregistrari').delete(id); });
// Înlocuiește toate înregistrările unui tabel.
export const replaceInreg = (tid, recs) => wtx(['inregistrari'], t => {
  const s = t.objectStore('inregistrari');
  deleteByIndex(s, 'tabel', tid, () => recs.forEach(r => s.put(r)));
});

export async function requestPersist() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch { /* ignorat */ }
  return false;
}
