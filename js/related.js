// Valori asociate: pentru un câmp „din alt tabel” (ex. Client, cu valori din Persoane › Nume) se pot afișa
// și alte câmpuri ale înregistrării găsite în tabelul sursă (ex. Telefon, Adresa).
// Fiecare valoare asociată e un câmp virtual, doar pentru afișare, cu id-ul „idCâmp>idCâmpSursă”.
import { cache } from './state.js';
import { getVal, isEmpty, can, lookupTexts, isMulti, show } from './fields.js';
import { norm } from './format.js';
import { resolveRef, sourceRecords } from './tableref.js';

const MEDIA = ['photo', 'signature', 'password'];
export const relId = (fid, sid) => `${fid}>${sid}`;
export const isRelId = id => String(id).includes('>');

// Câmpurile „din alt tabel” ale tabelului, cu tabelul sursă și câmpurile care se pot asocia.
// -> [{ f, st, sf, fields }]
export async function relSources(t) {
  const out = [];
  for (const f of t.fields) {
    const L = f.lookup;
    if (!L?.on || (!L.tid && !L.names) || !can.lookup(f.type)) continue;
    const res = await resolveRef(L); // tabelul sursă poate fi din orice colecție
    const st = res?.t, sf = res?.f;
    if (!st || !sf) continue;
    out.push({ f, st, sf, fields: st.fields.filter(x => !MEDIA.includes(x.type) && x.id !== sf.id) });
  }
  return out;
}

// Câmpurile virtuale pentru id-urile cerute („fid>sid”), gata de folosit cu getVal / show.
// -> Map(id -> câmp virtual)
export async function relFields(t, ids) {
  const want = new Set(ids.filter(isRelId));
  const out = new Map();
  if (!want.size) return out;
  for (const src of await relSources(t)) {
    const chosen = src.fields.filter(x => want.has(relId(src.f.id, x.id)));
    if (!chosen.length) continue;
    const recs = await sourceRecords(src.st, cache);
    // valoarea câmpului sursă (ca text) -> prima înregistrare găsită
    const index = new Map();
    for (const r of recs) for (const s of lookupTexts(src.sf, getVal(src.st, r, src.sf))) if (!index.has(norm(s))) index.set(norm(s), r);
    const findOne = v => (isEmpty(v) ? null : index.get(norm(String(typeof v === 'number' ? String(v).replace('.', ',') : v))) || null);
    const find = rec => findOne(rec.data?.[src.f.id]);
    // alegere multiplă: valorile asociate ale fiecărei valori alese, ca text („0722…, 0744…”)
    const multi = isMulti(src.f);
    const multiGet = x => rec => {
      const v = rec.data?.[src.f.id];
      const parts = (Array.isArray(v) ? v : isEmpty(v) ? [] : [v]).map(findOne).filter(Boolean)
        .map(m => getVal(src.st, m, x)).filter(y => !isEmpty(y)).map(y => show(x, y));
      return parts.length ? parts.join(', ') : null;
    };
    for (const x of chosen) {
      out.set(relId(src.f.id, x.id), multi ? {
        ...x, type: 'text', list: { on: false }, choice: { on: false }, id: relId(src.f.id, x.id), name: `${src.f.name} › ${x.name}`, shortName: x.name,
        rel: { fid: src.f.id, sid: x.id }, showInList: false, group: false, listEdit: false, readOnly: true,
        totals: {}, rules: [], lookup: { on: false }, ...relPos(src.f, x.id), relGet: multiGet(x),
      } : {
        ...x, id: relId(src.f.id, x.id), name: `${src.f.name} › ${x.name}`, shortName: x.name,
        rel: { fid: src.f.id, sid: x.id }, showInList: false, group: false, listEdit: false, readOnly: true,
        totals: {}, rules: [], lookup: { on: false }, ...relPos(src.f, x.id),
        relGet: rec => { const m = find(rec); return m ? getVal(src.st, m, x) : null; },
      });
    }
  }
  return out;
}

// Poziția în card a unei valori asociate (setată în design): fără rând = sub valoarea câmpului, text mai mic.
function relPos(f, sid) {
  const p = f.lookup?.showPos?.[sid] || {};
  return { listRow: p.listRow || '', listAlign: p.listAlign || 'left', listLabel: p.listLabel ?? true };
}

// Valorile asociate afișate în listă (setate în Design la câmpul „din alt tabel”): Map(idCâmp -> [câmpuri virtuale])
export async function listRelated(t) {
  const ids = t.fields.flatMap(f => (f.lookup?.on && Array.isArray(f.lookup.show) ? f.lookup.show.map(s => relId(f.id, s)) : []));
  const all = await relFields(t, ids);
  const out = new Map();
  for (const vf of all.values()) (out.get(vf.rel.fid) || out.set(vf.rel.fid, []).get(vf.rel.fid)).push(vf);
  return out;
}
