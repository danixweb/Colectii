// Câmpuri din alte tabele în grafice (R11 G6). Graficul unui tabel poate grupa și după:
//   - câmpurile înregistrării principale, la un subtabel (ex. Linii grupate după „Client” din Facturi);
//     id-ul câmpului virtual: „^idCâmpPrincipal”;
//   - câmpurile tabelului legat prin „valori din alt tabel” (ex. Cheltuieli grupate după „Tip” din Furnizori,
//     prin câmpul Furnizor); id-ul: „idCâmp>idCâmpSursă”, la fel ca valorile asociate (related.js).
// Câmpurile virtuale au relGet (getVal le citește ca pe celelalte), deci gruparea, sortarea și măsurile din
// aggregate.js / charts.js nu se schimbă. Se încarcă (asincron) înainte de calcul, cu loadExt, și se țin
// în memorie pe tabel; extField le găsește apoi pe loc.
import * as db from './db.js';
import { cache } from './state.js';
import { getVal } from './fields.js';
import { relSources, relFields, relId, isRelId } from './related.js';
import { sourceRecords } from './tableref.js';
import { loadSubs } from './subtable.js';

export const PARENT = '^';
const SKIP = ['photo', 'signature', 'password', 'subtable'];
export const isParentId = id => typeof id === 'string' && id.startsWith(PARENT);
export const isExtId = id => isParentId(id) || (typeof id === 'string' && isRelId(id));
export const parentId = fid => PARENT + fid;

// idTabel -> { byId: Map(id -> câmp virtual), groups: [{ label, via, fields }] }
const REG = new Map();

export const extField = (t, id) => (isExtId(id) && REG.get(t?.id)?.byId.get(id)) || null;
// Grupele de câmpuri pentru expert: [{ label: 'Din Facturi', via: 'parent' | 'lookup', fields }]
export const extGroups = t => REG.get(t?.id)?.groups || [];
// Câmpul după id: al tabelului sau unul virtual încărcat.
export const fieldFinder = t => id => t.fields.find(x => x.id === id) || extField(t, id);

// Id-urile câmpurilor din alte tabele folosite de graficele tabelului.
export function chartExtIds(t) {
  const out = new Set();
  const add = id => { if (isExtId(id)) out.add(id); };
  for (const c of t.charts || []) {
    add(c.cat?.fid); add(c.split?.fid); add(c.size); add(c.target?.fid);
    for (const v of c.values || []) { add(v.fid); add(v.minus?.fid); }
  }
  return [...out];
}

// Încarcă câmpurile virtuale ale tabelului: ids = null → toate (expertul), altfel doar cele cerute.
// Datele (înregistrările principale, tabelele legate) se citesc din nou la fiecare apel.
export async function loadExt(t, ids = null) {
  if (!t) return;
  if (ids == null) ids = await allExtIds(t);
  if (!ids.length) { REG.delete(t.id); return; }
  const byId = new Map(), groups = [];
  // câmpurile înregistrării principale
  const pids = ids.filter(isParentId);
  if (pids.length && t.parentTid) {
    const pt = await db.getTabel(t.parentTid);
    if (pt) {
      const precs = await sourceRecords(pt, cache);
      await loadSubs(pt, cache); // formulele principalului pot aduna din subtabele (ex. Total = SUM(Linii.Suma))
      const byPid = new Map(precs.map(r => [r.id, r]));
      const fields = [];
      for (const pf of pt.fields) {
        const id = parentId(pf.id);
        if (SKIP.includes(pf.type) || !pids.includes(id)) continue;
        const vf = virtual(pf, id, `${pt.name} › ${pf.name}`, rec => { const p = byPid.get(rec.pid); return p ? getVal(pt, p, pf) : null; });
        vf.via = 'parent';
        byId.set(id, vf); fields.push(vf);
      }
      if (fields.length) groups.push({ label: `Din ${pt.name} (înregistrarea principală)`, via: 'parent', fields });
    }
  }
  // câmpurile tabelelor legate prin „valori din alt tabel”
  const lids = ids.filter(id => !isParentId(id) && isRelId(id));
  if (lids.length) {
    const rel = await relFields(t, lids);
    const srcName = new Map((await relSources(t)).map(x => [x.f.id, x.st.name]));
    const byLf = new Map();
    for (const id of lids) {
      const vf = rel.get(id);
      if (!vf || SKIP.includes(vf.type)) continue;
      vf.via = 'lookup';
      byId.set(id, vf);
      (byLf.get(vf.rel.fid) || byLf.set(vf.rel.fid, []).get(vf.rel.fid)).push(vf);
    }
    for (const [lf, fields] of byLf) {
      const f = t.fields.find(x => x.id === lf);
      groups.push({ label: `Din ${srcName.get(lf) || 'tabelul legat'}, prin ${f?.name || '?'}`, via: 'lookup', fields });
    }
  }
  REG.set(t.id, { byId, groups });
}

// Toate câmpurile din alte tabele pe care le poate folosi graficul tabelului.
async function allExtIds(t) {
  const ids = [];
  if (t.parentTid) {
    const pt = await db.getTabel(t.parentTid);
    if (pt) for (const pf of pt.fields) if (!SKIP.includes(pf.type)) ids.push(parentId(pf.id));
  }
  for (const src of await relSources(t)) for (const x of src.fields) if (!SKIP.includes(x.type)) ids.push(relId(src.f.id, x.id));
  return ids;
}

function virtual(f, id, name, relGet) {
  return {
    ...f, id, name, shortName: f.name, showInList: false, group: false, listEdit: false, readOnly: true,
    totals: {}, rules: [], lookup: { on: false }, relGet,
  };
}
