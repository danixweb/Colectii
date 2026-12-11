// Stare în memorie: tabelul curent cu înregistrările lui, starea listei (căutare, filtre, sortare).
import * as db from './db.js';
import { migrateForm } from './sections.js';

export const state = {
  view: {},   // tid -> {q, filters, sort, searchOpen}
  order: {},  // tid -> [id înregistrări în ordinea listei]
  dup: null,  // date pentru „Duplică înregistrarea”
};

export const cache = { tid: null, table: null, records: [] };

export async function loadTable(tid, force = false) {
  if (force || cache.tid !== tid) {
    const t = await db.getTabel(tid);
    if (!t) return null;
    t.autoNext = t.autoNext || {};
    if (Array.isArray(t.forms)) t.forms = t.forms.map(migrateForm); // machetele vechi trec pe secțiuni
    cache.tid = tid;
    cache.table = t;
    cache.records = await db.listInreg(tid);
  }
  return cache.table;
}

export const invalidate = () => { cache.tid = null; cache.table = null; cache.records = []; };

export function viewState(tid) {
  return state.view[tid] || (state.view[tid] = { q: '', filters: [], sort: null, searchOpen: false, tab: null });
}
