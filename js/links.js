// Legăturile între formulare / rapoarte și subformularele / subrapoartele lor, prin perechi de câmpuri (ca în Access:
// „Link Master Fields” / „Link Child Fields”).
//
// Elementul: { kind: 'subform', ref: { cid, tid, formId, names: { col, tab, form } }, links: [{ m, c, mn, cn }] | 'pid' }
//   m / c   = id-ul câmpului din master / din tabelul copil; mn / cn = numele lor (legătura se reface pe alt telefon)
//   'pid'   = subtabelul intern (înregistrările copilului au pid = id-ul master-ului)
// Între 1 și 3 perechi; o înregistrare copil se potrivește când toate perechile au valori egale.
// Potrivirea e cea de la „Valori din alt tabel”: fără diacritice și majuscule la text, numere ca numere,
// date ca date; valorile multiple ale unui câmp Alegere se potrivesc pe oricare valoare.
import { getVal, lookupTexts, ftype, isEmpty, isMulti } from './fields.js';
import { sectionList } from './sections.js';
import { findTable } from './tableref.js';
import { norm } from './format.js';

export const MAX_PAIRS = 3;
export const MAX_DEPTH = 3;
const SEP = '\u0001';

// Cheile unei valori (mai multe la alegere multiplă).
const keysOf = (f, v) => (isEmpty(v) ? [] : [...new Set(lookupTexts(f, v).map(s => norm(s).trim()).filter(Boolean))]);

// Produsul cartezian al cheilor perechilor (de obicei câte o cheie pe pereche) -> chei compuse.
function combos(lists) {
  let out = [''];
  for (const [i, l] of lists.entries()) {
    if (!l.length) return [];
    const next = [];
    for (const a of out) for (const b of l) next.push(i ? a + SEP + b : b);
    out = next.length > 1000 ? next.slice(0, 1000) : next;
  }
  return out;
}

// Câmpul după id, apoi după nume (legătura dintr-un fișier de pe alt telefon).
const fieldOf = (t, id, name) => t.fields.find(x => x.id === id) || (name ? t.fields.find(x => norm(x.name) === norm(name)) : null) || null;

// Perechile rezolvate: [{ mf, cf }] sau null dacă lipsește un câmp.
export function resolvePairs(mt, ct, links) {
  if (!Array.isArray(links) || !links.length) return null;
  const out = [];
  for (const p of links) {
    const mf = fieldOf(mt, p.m, p.mn), cf = fieldOf(ct, p.c, p.cn);
    if (!mf || !cf) return null;
    out.push({ mf, cf });
  }
  return out;
}

// Legătura pregătită o dată la deschidere: index pe valorile legate ale tabelului copil.
// -> { rowsFor(mrec) -> înregistrările copil, values(mrec) -> { idCâmpCopil: valoare } (pentru o înregistrare nouă) }
export function makeLinker(mt, ct, childRows, links) {
  if (links === 'pid') {
    const by = new Map();
    for (const r of childRows) if (r.pid) (by.get(r.pid) || by.set(r.pid, []).get(r.pid)).push(r);
    return { pid: true, rowsFor: m => (m?.id ? by.get(m.id) || [] : []), values: () => ({}) };
  }
  const pairs = resolvePairs(mt, ct, links);
  if (!pairs) return { broken: true, rowsFor: () => [], values: () => ({}) };
  const index = new Map();
  for (const r of childRows) {
    for (const k of combos(pairs.map(p => keysOf(p.cf, getVal(ct, r, p.cf))))) {
      const a = index.get(k);
      if (!a) index.set(k, [r]); else if (a[a.length - 1] !== r) a.push(r);
    }
  }
  return {
    pairs,
    index,
    rowsFor(mrec) {
      if (!mrec) return [];
      const ks = combos(pairs.map(p => keysOf(p.mf, getVal(mt, mrec, p.mf))));
      if (ks.length === 1) return index.get(ks[0]) || [];
      const seen = new Set(), out = [];
      for (const k of ks) for (const r of index.get(k) || []) if (!seen.has(r)) { seen.add(r); out.push(r); }
      return out;
    },
    // valorile legate pentru o înregistrare copil nouă (valoarea master-ului, copiată în câmpul copil)
    values(mrec) {
      const o = {};
      for (const p of pairs) {
        if (p.cf.type === 'formula' || p.cf.type === 'autonumber') continue;
        let v = mrec ? getVal(mt, mrec, p.mf) : null;
        if (isEmpty(v)) continue;
        if (Array.isArray(v) && !isMultiField(p.cf)) v = v[0];
        if (linkKind(p.cf) === 'text' && linkKind(p.mf) !== 'text') v = lookupTexts(p.mf, v)[0];
        else if (linkKind(p.cf) === 'num' && typeof v === 'string') { const n = Number(norm(v).replace(/\./g, '').replace(',', '.')); if (!Number.isFinite(n)) continue; v = n; }
        o[p.cf.id] = v;
      }
      return o;
    },
  };
}
const isMultiField = f => isMulti(f);

// ---- Tipurile perechilor
const NOLINK = ['photo', 'signature', 'password', 'subtable', 'gps', 'time'];
export function linkKind(f) {
  if (!f || NOLINK.includes(f.type)) return null;
  const T = ftype(f);
  if (['int', 'decimal', 'currency', 'autonumber', 'formula'].includes(T)) return 'num';
  if (['date', 'datetime'].includes(T)) return 'date';
  if (T === 'bool') return 'bool';
  return 'text';
}
// null = compatibile; altfel mesajul. Textul se potrivește și cu numere (coduri scrise ca text).
export function pairProblem(mf, cf) {
  const a = linkKind(mf), b = linkKind(cf);
  if (!a) return `Câmpul „${mf.name}” nu se poate folosi la legătură`;
  if (!b) return `Câmpul „${cf.name}” nu se poate folosi la legătură`;
  if (a === b || (a === 'text' && b === 'num') || (a === 'num' && b === 'text')) return null;
  const L = { num: 'număr', date: 'dată', bool: 'Da/Nu', text: 'text' };
  return `„${mf.name}” (${L[a]}) și „${cf.name}” (${L[b]}) nu se pot potrivi`;
}

// Toate problemele unei legături (pentru editor): [mesaje]. Câmpurile șterse sau redenumite sunt semnalate clar.
export function checkLinks(mt, ct, links) {
  if (links === 'pid') return ct.parentTid === mt.id ? [] : [`„${ct.name}” nu este subtabelul lui „${mt.name}”`];
  const out = [];
  if (!Array.isArray(links) || !links.length) return ['Alege cel puțin o pereche de câmpuri (master = copil)'];
  if (links.length > MAX_PAIRS) out.push(`Cel mult ${MAX_PAIRS} perechi de câmpuri`);
  const seen = new Set();
  links.forEach((p, i) => {
    const mf = fieldOf(mt, p.m, p.mn), cf = fieldOf(ct, p.c, p.cn);
    const n = `Perechea ${i + 1}: `;
    if (!mf) out.push(n + (p.mn ? `câmpul „${p.mn}” nu mai există în „${mt.name}”` : `alege câmpul din „${mt.name}”`));
    if (!cf) out.push(n + (p.cn ? `câmpul „${p.cn}” nu mai există în „${ct.name}”` : `alege câmpul din „${ct.name}”`));
    if (mf && cf) {
      const pr = pairProblem(mf, cf);
      if (pr) out.push(n + pr);
      const k = mf.id + '>' + cf.id;
      if (seen.has(k)) out.push(n + 'aceeași pereche e de două ori');
      seen.add(k);
    }
  });
  return out;
}

// Completează numele câmpurilor în perechi (înainte de salvare).
export function fillLinkNames(mt, ct, links) {
  if (!Array.isArray(links)) return links;
  return links.map(p => {
    const mf = fieldOf(mt, p.m, p.mn), cf = fieldOf(ct, p.c, p.cn);
    return { m: mf?.id || p.m || '', c: cf?.id || p.c || '', mn: mf?.name || p.mn || '', cn: cf?.name || p.cn || '' };
  });
}

// Perechi propuse: câmpuri cu același nume și tipuri compatibile; altfel câmpul copil care are ca sursă
// („Valori din alt tabel”) tabelul master.
export function suggestLinks(mt, ct) {
  if (ct.parentTid === mt.id) return 'pid';
  const out = [];
  for (const cf of ct.fields) {
    if (cf.lookup?.on && cf.lookup.tid === mt.id) {
      const mf = mt.fields.find(x => x.id === cf.lookup.fid);
      if (mf && !pairProblem(mf, cf)) return [{ m: mf.id, c: cf.id, mn: mf.name, cn: cf.name }];
    }
  }
  for (const cf of ct.fields) {
    const mf = mt.fields.find(x => norm(x.name) === norm(cf.name));
    if (mf && linkKind(mf) && !pairProblem(mf, cf)) out.push({ m: mf.id, c: cf.id, mn: mf.name, cn: cf.name });
    if (out.length >= 1) break;
  }
  return out;
}

// ---- Subformularele unei machete, cicluri și adâncime
export const subformItems = fm => sectionList(fm).flatMap(x => x.s?.items || []).filter(it => it.kind === 'subform' && it.ref);
const refKey = r => `${r.tid}/${r.formId}`;

// getForm(ref) -> macheta (sincron; din tabelele încărcate) sau null.
// Adâncimea subformularelor sub o machetă (0 = fără subformulare); Infinity la ciclu.
export function nestDepth(getForm, ref, path = new Set()) {
  const k = refKey(ref);
  if (path.has(k)) return Infinity;
  const fm = getForm(ref);
  if (!fm) return 0;
  path.add(k);
  let d = 0;
  for (const it of subformItems(fm)) d = Math.max(d, 1 + nestDepth(getForm, it.ref, path));
  path.delete(k);
  return d;
}

// Se poate pune macheta child ca subformular în parent? null sau mesajul.
export function nestProblem(getForm, parentRef, childRef) {
  if (refKey(parentRef) === refKey(childRef)) return 'O machetă nu se poate conține pe ea însăși';
  const contains = (ref, target, seen = new Set()) => {
    const k = refKey(ref);
    if (k === refKey(target)) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    const fm = getForm(ref);
    return !!fm && subformItems(fm).some(it => contains(it.ref, target, seen));
  };
  const cf = getForm(childRef);
  if (!cf) return 'Macheta aleasă nu mai există';
  if (contains(childRef, parentRef)) return `„${cf.name}” o conține deja pe aceasta (ar fi un cerc)`;
  const d = 1 + nestDepth(getForm, childRef);
  if (d + depthAbove(getForm, parentRef) > MAX_DEPTH) return `Cel mult ${MAX_DEPTH} niveluri de subformulare`;
  return null;
}
// Câte niveluri sunt deasupra unei machete (cea mai lungă cale de la o machetă care o conține); folosește
// lista tuturor machetelor dată prin getForm.all (opțional).
function depthAbove(getForm, ref) {
  if (!getForm.all) return 0;
  const memo = new Map();
  const up = (r, seen) => {
    const k = refKey(r);
    if (memo.has(k)) return memo.get(k);
    if (seen.has(k)) return 0;
    seen.add(k);
    let d = 0;
    for (const { ref: pr, fm } of getForm.all()) if (subformItems(fm).some(it => refKey(it.ref) === k)) d = Math.max(d, 1 + up(pr, seen));
    seen.delete(k);
    memo.set(k, d);
    return d;
  };
  return up(ref, new Set());
}

// getForm din tabelele încărcate: [{ t, ... }] -> funcție (ref -> machetă), cu .all() pentru depthAbove.
export function formGetter(tables) {
  const byId = new Map(tables.map(t => [t.id, t]));
  const g = ref => {
    const t = byId.get(ref.tid) || (ref.names?.tab ? tables.find(x => norm(x.name) === norm(ref.names.tab)) : null);
    if (!t) return null;
    return (t.forms || []).find(f => f.id === ref.formId) || (ref.names?.form ? (t.forms || []).find(f => norm(f.name) === norm(ref.names.form)) : null) || null;
  };
  g.all = () => tables.flatMap(t => (t.forms || []).map(fm => ({ ref: { tid: t.id, formId: fm.id }, fm })));
  return g;
}

// Rezolvă referința unui subformular: { t, fm } sau null (tabel / machetă ștearsă). all = allTables() (opțional).
export async function resolveSubform(ref, all = null) {
  const t = await findTable(ref, all);
  if (!t) return null;
  const fm = (t.forms || []).find(f => f.id === ref.formId) || (ref.names?.form ? (t.forms || []).find(f => norm(f.name) === norm(ref.names.form)) : null);
  return fm ? { t, fm } : { t, fm: null };
}

// Completează numele în referință și în perechi (înainte de salvare).
export function fillSubformNames(item, mt, ct, colName = '') {
  const fm = (ct.forms || []).find(f => f.id === item.ref.formId);
  item.ref = { ...item.ref, cid: ct.colectieId, tid: ct.id, names: { col: colName, tab: ct.name, form: fm?.name || item.ref.names?.form || '' } };
  item.links = item.links === 'pid' ? 'pid' : fillLinkNames(mt, ct, item.links);
  return item;
}
