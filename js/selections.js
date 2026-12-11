// Selecții de înregistrări salvate (etapa 3, R0.1), păstrate în tabel: t.selections.
// Selecție: { id, name, kind: 'dynamic' | 'fixed', q, filters, tab, sort, ids?, created }
//   dynamic = după căutare, filtre, tab și sortare: se recalculează la fiecare deschidere;
//   fixed   = înregistrările bifate (ids), în ordinea sortării salvate.
// Aceeași selecție alimentează lista, graficele și rapoartele (selectionRows).
import { uid } from './format.js';
import { computeView } from './rows.js';

const clone = v => (v == null ? v : structuredClone(v));

export function normSelection(s) {
  const kind = s?.kind === 'fixed' ? 'fixed' : 'dynamic';
  return {
    id: s?.id || uid(), name: String(s?.name || 'Selecție'), kind,
    q: typeof s?.q === 'string' ? s.q : '',
    filters: Array.isArray(s?.filters) ? s.filters : [],
    tab: s?.tab ?? null,
    sort: s?.sort && typeof s.sort === 'object' ? s.sort : null,
    ...(kind === 'fixed' ? { ids: Array.isArray(s?.ids) ? s.ids.filter(x => typeof x === 'string') : [] } : {}),
    created: s?.created || Date.now(),
  };
}

// Selecție dinamică din starea listei (vs = { q, filters, tab, sort }).
export const fromView = (vs, name) => normSelection({ name, kind: 'dynamic', q: (vs.q || '').trim(), filters: clone(vs.filters || []), tab: vs.tab ?? null, sort: clone(vs.sort) });

// Selecție fixă: înregistrările date (id-uri), cu sortarea listei din care au fost alese.
export const fromIds = (ids, name, sort = null) => normSelection({ name, kind: 'fixed', ids: [...ids], sort: clone(sort) });

// Starea de listă echivalentă (pentru computeView). Selecția fixă restrânge rândurile la ids.
export function viewOf(s) {
  s = normSelection(s);
  return { q: s.q, filters: clone(s.filters), tab: s.tab, sort: clone(s.sort), ids: s.kind === 'fixed' ? s.ids : null };
}

// Înregistrările selecției, în ordinea ei. Un tab salvat care nu mai există dă o selecție goală
// (lista, în schimb, trece pe „Toate”). opts: { findField } ca la computeView.
export function selectionRows(t, recs, s, opts = {}) {
  const vs = viewOf(s);
  const v = computeView(t, recs, vs, opts);
  if (vs.tab != null && v.tab == null) return [];
  return v.rows;
}

// Salvează (adaugă sau înlocuiește după id) / șterge o selecție în tabel; tabelul se scrie de către apelant.
export function putSelection(t, s) {
  s = normSelection(s);
  const list = (t.selections || []).filter(x => x.id !== s.id);
  t.selections = [...list, s];
  return s;
}
export function dropSelection(t, id) {
  t.selections = (t.selections || []).filter(x => x.id !== id);
}

// La copierea unui tabel (fișier, duplicare, șablon, restaurare) înregistrările primesc id-uri noi:
// selecțiile fixe trec pe noile id-uri; fără date (recMap null) sau fără nicio înregistrare găsită, ele dispar.
// Întoarce true dacă s-a schimbat ceva.
export function remapSelections(t, recMap) {
  const before = JSON.stringify(t.selections || []);
  t.selections = (t.selections || []).map(normSelection).flatMap(s => {
    if (s.kind !== 'fixed') return [s];
    const ids = recMap ? s.ids.map(id => recMap[id]).filter(Boolean) : [];
    return ids.length ? [{ ...s, ids }] : [];
  });
  return JSON.stringify(t.selections) !== before;
}
