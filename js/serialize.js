// Transformarea colecțiilor în JSON și înapoi – un singur loc, folosit de: salvare / deschidere fișiere,
// duplicare colecție, (mai târziu) duplicare / mutare tabel și Google Drive.
// Formatul versiunea 2:
//   { format, version: 3, saved, colectie: { id, name, crypto },
//     tabele: [{ id, name, order, parentTid, link, forms, defForm, shareTpl, selections, charts, fields, autoNext?, records? }],
//     fisiere?: [{ id, tabelId, recId, fid, mime, w, h, created, data (base64), thumb? (base64) }] }
// format: 'colectii-structura' (doar structura), 'colectii-date' (doar datele), 'colectii-complet' (ambele),
// 'colectii-tabel' (un singur tabel cu subtabelele lui; structura și, opțional, datele – vezi exportTable).
// Versiunea 1 (fără subtabele, formulare, fișiere) se citește în continuare.
import * as db from './db.js';
import { normTable, remapLookups } from './fields.js';
import { allTables, fillRefNames } from './tableref.js';
import { recrypt, lock, unlockForeign } from './crypto.js';
import { uid, norm, uniqueName } from './format.js';
import { needMigration, migrateImages, copyImages } from './media.js';
import { remapSelections } from './selections.js';
import { remapDashboards } from './dashmodel.js';
import { migrateForm } from './sections.js';

export const F_STRUCT = 'colectii-structura';
export const F_DATA = 'colectii-date';
export const F_FULL = 'colectii-complet';
export const F_TABLE = 'colectii-tabel';
export const VERSION = 3; // 3: formularele și rapoartele pe secțiuni (sections.js); fișierele 1–2 se deschid în continuare
const MEDIA = ['photo', 'signature'];

export const hasStructure = j => j?.format === F_STRUCT || j?.format === F_FULL;
export const hasData = j => j?.format === F_DATA || j?.format === F_FULL;

// ---- Blob <-> base64
export async function blobToB64(b) {
  if (!b) return null;
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBlob(s, mime = 'application/octet-stream') {
  if (!s) return null;
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// Structura unui tabel, așa cum se scrie în fișier.
function tableStructure(t) {
  return {
    id: t.id, name: t.name, order: t.order, fields: t.fields,
    ...(t.parentTid ? { parentTid: t.parentTid } : {}),
    ...(t.link?.length ? { link: t.link } : {}),
    ...(t.forms?.length ? { forms: t.forms.map(migrateForm) } : {}),
    ...(t.defForm ? { defForm: t.defForm } : {}),
    ...(t.shareTpl?.length ? { shareTpl: t.shareTpl } : {}),
    ...(t.selections?.length ? { selections: t.selections } : {}),
    ...(t.charts?.length ? { charts: t.charts } : {}),
    ...(t.card ? { card: t.card } : {}),
  };
}

// Colecția ca obiect JSON. opts: { structure, data } (implicit ambele); { files: false } – fără imagini
// (le adaugă exportCollectionBlob, una câte una).
// Fără structură, câmpurile apar doar cu { id, name, type } (pentru potrivirea datelor la încărcare).
// panourile de bord (R11 G5) călătoresc cu structura colecției; id-urile tabelelor se refac la deschidere
const dashPart = c => (structureDash(c) ? { dashboards: c.dashboards, ...(c.dashPin ? { dashPin: c.dashPin } : {}) } : {});
const structureDash = c => Array.isArray(c.dashboards) && c.dashboards.length;

export async function exportCollection(cid, { structure = true, data = true, files = true } = {}) {
  const c = await db.getColectie(cid);
  if (!c) throw new Error('Colecția nu există');
  const tabs = await db.listTabele(cid);
  if (structure) {
    // sursele „din alt tabel” primesc numele, ca să fie regăsite pe alt telefon
    const all = await allTables();
    for (const t of tabs) for (const f of t.fields) if (f.lookup?.on) await fillRefNames(f.lookup, all);
  }
  const out = {
    format: structure && data ? F_FULL : structure ? F_STRUCT : F_DATA,
    version: VERSION, saved: new Date().toISOString(),
    colectie: { id: c.id, name: c.name, ...(c.crypto ? { crypto: c.crypto } : {}), ...dashPart(c) },
    tabele: [],
  };
  let nRec = 0;
  const fisiere = [];
  for (const t of tabs) {
    const ot = structure ? tableStructure(t) : { id: t.id, name: t.name, fields: t.fields.map(f => ({ id: f.id, name: f.name, type: f.type })) };
    if (data) {
      const recs = (await db.listInreg(t.id)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
      nRec += recs.length;
      ot.autoNext = t.autoNext || {};
      ot.records = recs.map(({ id, pid, data: d, seq, created, updated }) => ({ id, ...(pid ? { pid } : {}), data: d, seq, created, updated }));
      if (files) for (const f of await db.listFilesTable(t.id)) fisiere.push(await fileEntry(f));
    }
    out.tabele.push(ot);
  }
  if (data && files) out.fisiere = fisiere;
  return { json: out, nRec, nFiles: fisiere.length, name: c.name };
}

// O imagine din „fisiere”, așa cum se scrie în fișier (base64).
const fileEntry = async f => ({
  id: f.id, tabelId: f.tabelId, recId: f.recId, fid: f.fid, mime: f.mime || f.blob?.type || '',
  w: f.w, h: f.h, created: f.created, data: await blobToB64(f.blob), ...(f.thumb ? { thumb: await blobToB64(f.thumb) } : {}),
});

// Colecția ca fișier (Blob), construit pe bucăți: structura și înregistrările, apoi imaginile una câte una.
// În memorie stă cel mult o imagine în base64, nu tot fișierul ca text (de 2–3 ori), ca la colecțiile mari
// cu imagini telefonul să nu rămână fără memorie. Conținutul e același JSON ca exportCollection.
// sig = amprentă ieftină a conținutului (fără citirea imaginilor): structura, înregistrările și lista
// imaginilor (id, mărime) – pentru „doar dacă s-a schimbat ceva”. Imaginile nu se modifică pe loc decât
// prin recomprimare, care le schimbă mărimea.
// -> { blob (sau null cu onlySig), sig, nRec, nFiles, name }
export async function exportCollectionBlob(cid, { structure = true, data = true, onlySig = false, skipIfSig = null } = {}) {
  const { json, nRec, name } = await exportCollection(cid, { structure, data, files: false });
  const metas = [];
  if (data) for (const t of await db.listTabele(cid)) for (const f of await db.listFilesTable(t.id)) metas.push(f);
  const sig = await sha256(JSON.stringify({ ...json, saved: '', fisiere: undefined })
    + '|' + metas.map(f => `${f.id}:${f.blob?.size || 0}:${f.thumb?.size || 0}`).join(','));
  if (onlySig || (skipIfSig && skipIfSig === sig)) return { blob: null, sig, nRec, nFiles: metas.length, name };
  const parts = [];
  if (data) {
    // „fisiere” e ultima cheie: textul se termină cu „"fisiere":[]}”; se taie „]}” și imaginile se adaugă după „[”
    const head = JSON.stringify({ ...json, fisiere: [] });
    parts.push(head.slice(0, -2));
    for (let i = 0; i < metas.length; i++) {
      // textul imaginii trece imediat într-un Blob și poate fi eliberat din memorie
      parts.push(new Blob([(i ? ',' : '') + JSON.stringify(await fileEntry(metas[i]))]));
    }
    parts.push(']}');
  } else parts.push(JSON.stringify(json));
  return { blob: new Blob(parts, { type: 'application/json' }), sig, nRec, nFiles: metas.length, name };
}

// Citește un fișier JSON (Blob / File) pe bucăți. Lista „fisiere” de pe primul nivel (imaginile în base64,
// partea mare a fișierului) se citește element cu element, iar fiecare imagine devine imediat Blob
// (f.blob, f.thumbBlob, fără f.data / f.thumb): în memorie stă cel mult o imagine ca text, nu tot fișierul
// (de 2–3 ori). Restul fișierului (structura, înregistrările) se citește cu JSON.parse.
// Aruncă SyntaxError dacă fișierul nu e JSON valid. -> obiectul JSON
export async function readJsonBlob(blob, { chunk = 4 << 20 } = {}) {
  const dec = new TextDecoder('utf-8');
  const head = [];          // textul din afara listei „fisiere”
  let elem = null;          // bucățile elementului curent din „fisiere” (null = nu suntem într-un element)
  const files = [];
  let depth = 0, inStr = false, esc = false;
  let strStart = -1, strParts = null, lastKey = null, afterKey = false;
  let inFiles = false, sawFiles = false;
  const finishElem = text => {
    const f = JSON.parse(text);
    if (f && typeof f === 'object') {
      if (typeof f.data === 'string') { f.blob = b64ToBlob(f.data, f.mime); delete f.data; }
      if (typeof f.thumb === 'string') { f.thumbBlob = b64ToBlob(f.thumb, 'image/jpeg'); delete f.thumb; }
      files.push(f);
    }
  };
  for (let pos = 0; pos < blob.size || pos === 0; pos += chunk) {
    const last = pos + chunk >= blob.size;
    const s = dec.decode(await blob.slice(pos, pos + chunk).arrayBuffer(), { stream: !last });
    let headStart = inFiles ? -1 : 0, elemStart = elem ? 0 : -1;
    if (strParts) strStart = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      if (inStr) {
        if (esc) esc = false;
        else if (ch === 92) esc = true; // \
        else if (ch === 34) { // " de închidere
          inStr = false;
          if (strParts) { strParts.push(s.slice(strStart, i)); lastKey = strParts.join(''); strParts = null; afterKey = true; }
        }
        continue;
      }
      if (ch === 34) { // " de deschidere
        inStr = true;
        // cheile de pe primul nivel (scurte) se rețin, ca să găsim „fisiere”
        if (depth === 1) { strParts = []; strStart = i + 1; } else afterKey = false;
        continue;
      }
      if (ch === 123 || ch === 91) { // { [
        if (inFiles && depth === 2 && ch === 123) { elem = []; elemStart = i; }
        if (!inFiles && depth === 1 && ch === 91 && afterKey && lastKey === 'fisiere') {
          // începe lista „fisiere”: în text rămâne „[]”, elementele se citesc separat
          head.push(s.slice(headStart, i + 1)); headStart = -1;
          inFiles = true; sawFiles = true;
        }
        depth++; afterKey = false;
        continue;
      }
      if (ch === 125 || ch === 93) { // } ]
        depth--; afterKey = false;
        if (elem && depth === 2 && ch === 125) {
          elem.push(s.slice(elemStart, i + 1));
          finishElem(elem.join('')); elem = null; elemStart = -1;
        } else if (inFiles && depth === 1 && ch === 93) { inFiles = false; headStart = i; } // „]” intră în text
        continue;
      }
      if (ch !== 58 && ch > 32) afterKey = false; // după cheie sunt permise doar „:” și spații
    }
    if (strParts) strParts.push(s.slice(strStart)); // cheie tăiată între bucăți
    if (elem) elem.push(s.slice(elemStart));
    if (headStart >= 0) head.push(s.slice(headStart));
    if (last) break;
  }
  const j = JSON.parse(head.join(''));
  if (sawFiles && j && typeof j === 'object' && Array.isArray(j.fisiere)) j.fisiere = files;
  return j;
}

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Fișierele din JSON pentru înregistrările încărcate. recMap: idVechi -> idNou, tabMap: idTabelVechi -> idTabelNou.
// Întoarce { files, fileMap } (fileMap: idFișierVechi -> idFișierNou).
function importFiles(j, recMap, tabMap) {
  const files = [], fileMap = {};
  for (const f of j.fisiere || []) {
    if (!recMap[f.recId] || !tabMap[f.tabelId]) continue;
    const id = uid();
    fileMap[f.id] = id;
    // din readJsonBlob imaginile vin deja ca Blob (f.blob, f.thumbBlob); din JSON obișnuit, ca base64
    const blob = f.blob instanceof Blob ? f.blob : b64ToBlob(f.data, f.mime);
    const thumb = f.thumbBlob instanceof Blob ? f.thumbBlob : f.thumb ? b64ToBlob(f.thumb, 'image/jpeg') : null;
    files.push({
      id, tabelId: tabMap[f.tabelId], recId: recMap[f.recId], fid: f.fid, mime: f.mime, w: f.w, h: f.h,
      created: f.created || Date.now(), blob, thumb,
    });
  }
  return { files, fileMap };
}

// Valorile câmpurilor imagine / semnătură care sunt id-uri de fișiere trec pe noile id-uri.
function remapFileValues(rec, mediaFields, fileMap) {
  for (const fid of mediaFields) {
    const v = rec.data[fid];
    if (Array.isArray(v)) rec.data[fid] = v.map(x => fileMap[x] || x);
    else if (typeof v === 'string' && fileMap[v]) rec.data[fid] = fileMap[v];
  }
}

// Colecție nouă din JSON (structură sau complet). Tabelele primesc id-uri noi; câmpurile își păstrează id-urile.
// opts: { name } – numele colecției (implicit cel din fișier, făcut unic); { withData } – încarcă și înregistrările.
// -> { c, idMap, nRec }
export async function createCollection(j, { name = null, withData = hasData(j) } = {}) {
  if (!hasStructure(j)) throw new Error('Fișierul nu conține structura unei colecții.');
  const existing = await db.listColectii();
  const c = {
    id: uid(), name: uniqueName(name || j.colectie?.name || 'Colecție', existing.map(x => x.name)), created: Date.now(),
    ...(j.colectie?.crypto ? { crypto: j.colectie.crypto } : {}),
  };
  const idMap = {};
  const tabs = (j.tabele || []).map((t, i) => {
    const nt = normTable({
      ...t, id: uid(), colectieId: c.id, name: t.name || `Tabel ${i + 1}`, order: t.order ?? i,
      autoNext: withData ? (t.autoNext || {}) : {}, created: Date.now(),
    });
    delete nt.records;
    // șablonul de partajare (id-uri de câmpuri; valorile asociate sunt „idCâmp>idCâmpSursă”)
    if (Array.isArray(t.shareTpl)) nt.shareTpl = t.shareTpl.filter(x => typeof x === 'string'); else delete nt.shareTpl;
    if (t.id) idMap[t.id] = nt.id;
    return nt;
  });
  for (const t of tabs) if (t.parentTid) t.parentTid = idMap[t.parentTid] || '';
  remapLookups(tabs, idMap);
  if (!withData) for (const t of tabs) remapSelections(t, null); // selecțiile fixe nu au înregistrări
  await db.saveColectie(c);
  for (const t of tabs) await db.saveTabel(t);
  let nRec = 0;
  if (withData) {
    const recMap = {}, all = [];
    for (const ft of j.tabele || []) {
      if (!idMap[ft.id]) continue;
      for (const r of ft.records || []) {
        const nr = { id: uid(), tabelId: idMap[ft.id], data: structuredClone(r.data || {}), seq: r.seq || 0, created: r.created || Date.now(), updated: r.updated || Date.now() };
        if (r.pid) nr.pid = r.pid;
        recMap[r.id] = nr.id;
        all.push(nr);
      }
    }
    remapParents(all, recMap);
    for (const t of tabs) if (remapSelections(t, recMap)) await db.saveTabel(t); // selecțiile fixe: id-urile noi
    const { files, fileMap } = importFiles(j, recMap, idMap);
    const media = Object.fromEntries(tabs.map(t => [t.id, t.fields.filter(f => MEDIA.includes(f.type)).map(f => f.id)]));
    for (const r of all) remapFileValues(r, media[r.tabelId], fileMap);
    if (all.length) await db.saveInregMany(all);
    if (files.length) await db.saveFiles(files);
    nRec = all.length;
    needMigration(); // fișierele vechi pot conține imagini ca text: se mută în „fisiere”
    await migrateImages();
  }
  if (Array.isArray(j.colectie?.dashboards) && j.colectie.dashboards.length) {
    c.dashboards = remapDashboards(j.colectie.dashboards, idMap);
    if (j.colectie.dashPin && c.dashboards.some(d => d.id === j.colectie.dashPin)) c.dashPin = j.colectie.dashPin;
    await db.saveColectie(c);
  }
  return { c, idMap, nRec };
}

// Înlocuiește colecția cid cu cea din JSON (complet), păstrându-i id-ul și numele (restaurare dintr-o copie).
// Întâi se scrie colecția nouă; doar după aceea se șterge cea veche, deci o eroare la scriere nu pierde nimic.
// Tabelele din alte colecții care luau valori din tabelele restaurate trec pe noile tabele.
// -> { c, nRec }
export async function replaceCollection(j, cid) {
  const old = await db.getColectie(cid);
  if (!old) return createCollection(j);
  const oldIds = new Set((await db.listTabele(cid)).map(t => t.id));
  const { c: tmp, idMap, nRec } = await createCollection(j, { name: old.name + ' (restaurare)' });
  await db.deleteColectie(cid);
  for (const t of await db.listTabele(tmp.id)) {
    t.colectieId = cid;
    for (const f of t.fields) if (f.lookup?.cid === tmp.id) f.lookup.cid = cid;
    await db.saveTabel(t);
  }
  await db.deleteColectie(tmp.id); // nu mai are tabele: se șterge doar înregistrarea colecției
  const c = { ...old, id: cid, name: old.name };
  if (tmp.crypto) c.crypto = tmp.crypto; else delete c.crypto;
  // panourile din copie, pe tabelele restaurate
  if (tmp.dashboards) { c.dashboards = tmp.dashboards; c.dashPin = tmp.dashPin || ''; } else { delete c.dashboards; delete c.dashPin; }
  await db.saveColectie(c);
  lock(cid); // cheia veche (dacă era deblocată) nu mai e valabilă pentru parolele restaurate
  // legăturile din celelalte colecții (id-urile din fișier sunt cele vechi, dacă e o copie a acestei colecții)
  for (const o of await db.listColectii()) {
    if (o.id === cid) continue;
    for (const t of await db.listTabele(o.id)) {
      let ch = false;
      for (const f of t.fields) {
        const l = f.lookup;
        if (l?.tid && oldIds.has(l.tid) && idMap[l.tid]) { l.tid = idMap[l.tid]; l.cid = cid; ch = true; }
      }
      if (ch) await db.saveTabel(t);
    }
  }
  return { c, nRec };
}

// ---- Un singur tabel (cu subtabelele lui), pentru a-l trimite cuiva fără toată colecția.
// -> { json, nRec, nFiles }
export async function exportTable(t, { data = true } = {}) {
  const c = await db.getColectie(t.colectieId);
  const ids = await db.withSubtables(t.id);
  const tabs = (await Promise.all(ids.map(id => db.getTabel(id)))).filter(Boolean);
  const all = await allTables();
  for (const x of tabs) for (const f of x.fields) if (f.lookup?.on) await fillRefNames(f.lookup, all);
  const out = {
    format: F_TABLE, version: VERSION, saved: new Date().toISOString(), withData: !!data,
    colectie: { id: c.id, name: c.name, ...(c.crypto ? { crypto: c.crypto } : {}) },
    tabele: [],
  };
  let nRec = 0;
  const fisiere = [];
  for (const x of tabs) {
    const ot = tableStructure(x);
    if (data) {
      const recs = (await db.listInreg(x.id)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
      nRec += recs.length;
      ot.autoNext = x.autoNext || {};
      ot.records = recs.map(({ id, pid, data: d, seq, created, updated }) => ({ id, ...(pid ? { pid } : {}), data: d, seq, created, updated }));
      for (const f of await db.listFilesTable(x.id)) {
        fisiere.push({
          id: f.id, tabelId: f.tabelId, recId: f.recId, fid: f.fid, mime: f.mime || f.blob?.type || '',
          w: f.w, h: f.h, created: f.created, data: await blobToB64(f.blob), ...(f.thumb ? { thumb: await blobToB64(f.thumb) } : {}),
        });
      }
    }
    out.tabele.push(ot);
  }
  if (data) out.fisiere = fisiere;
  return { json: out, nRec, nFiles: fisiere.length };
}

// Adaugă tabelul din fișier (cu subtabelele lui) în colecția cid. Valorile Parolă se re-criptează pentru
// colecția destinație (se cere parola principală a colecției din care provine fișierul, dacă e alta).
// -> { t, nRec } sau null (oprit, nimic scris)
export async function importTable(j, cid) {
  if (j?.format !== F_TABLE || !j.tabele?.length) throw new Error('Fișierul nu conține un tabel.');
  const dest = await db.listTabele(cid);
  const c = await db.getColectie(cid);
  const idMap = Object.fromEntries(j.tabele.filter(x => x.id).map(x => [x.id, uid()]));
  const now = Date.now();
  const used = dest.map(x => x.name);
  const tabs = j.tabele.map((x, i) => {
    const nt = normTable({ ...x, id: idMap[x.id] || uid(), colectieId: cid, name: uniqueName(x.name || `Tabel ${i + 1}`, used), autoNext: x.autoNext || {}, created: now });
    used.push(nt.name);
    delete nt.records;
    if (Array.isArray(x.shareTpl)) nt.shareTpl = x.shareTpl.filter(s => typeof s === 'string'); else delete nt.shareTpl;
    return nt;
  });
  tabs[0].order = dest.filter(x => !x.parentTid).length;
  for (const nt of tabs) if (nt.parentTid) nt.parentTid = idMap[nt.parentTid] || '';
  if (tabs[0].parentTid) delete tabs[0].parentTid; // un subtabel salvat singur devine tabel obișnuit
  remapLookups(tabs, idMap);
  // înregistrările, pregătite în memorie (cu parolele re-criptate) înainte de orice scriere
  const recMap = {}, all = [];
  for (const ft of j.tabele) {
    for (const r of ft.records || []) {
      const nr = { id: uid(), tabelId: idMap[ft.id], data: structuredClone(r.data || {}), seq: r.seq || 0, created: r.created || now, updated: r.updated || now };
      if (r.pid) nr.pid = r.pid;
      recMap[r.id] = nr.id;
      all.push(nr);
    }
  }
  const fc = j.colectie?.crypto;
  const sameKey = fc && c?.crypto && fc.salt === c.crypto.salt && JSON.stringify(fc.check) === JSON.stringify(c.crypto.check);
  if (all.length && fc && !sameKey) {
    const tmp = 'fisier:' + uid();
    const hasPw = tabs.some(nt => nt.fields.some(f => f.type === 'password')) && all.some(r => Object.values(r.data).some(v => v && typeof v === 'object' && typeof v.iv === 'string'));
    if (hasPw) {
      if (!(await unlockForeign(tmp, fc, j.colectie?.name || 'fișier'))) return null;
      try {
        for (const nt of tabs) if (!(await recrypt(nt, all.filter(r => r.tabelId === nt.id), tmp, cid))) return null;
      } finally { lock(tmp); }
    }
  }
  remapParents(all, recMap);
  for (const nt of tabs) remapSelections(nt, all.length ? recMap : null); // selecțiile fixe: id-urile noi
  const { files, fileMap } = importFiles(j, recMap, idMap);
  const media = Object.fromEntries(tabs.map(nt => [nt.id, nt.fields.filter(f => MEDIA.includes(f.type)).map(f => f.id)]));
  for (const r of all) remapFileValues(r, media[r.tabelId], fileMap);
  for (const nt of tabs) await db.saveTabel(nt);
  if (all.length) await db.saveInregMany(all);
  if (files.length) await db.saveFiles(files);
  return { t: tabs[0], nRec: all.length };
}

// Încarcă datele din JSON (date sau complet) într-o colecție existentă.
// Tabelele și câmpurile se potrivesc după id, apoi după nume. mode: 'add' | 'replace'.
// -> { nT, nR, skipped: [numele tabelelor din fișier care nu există] }
export async function importData(j, targetCid, mode) {
  if (!hasData(j)) throw new Error('Fișierul nu conține datele unei colecții.');
  const tabs = await db.listTabele(targetCid);
  let nT = 0, nR = 0;
  const skipped = [];
  const recMap = {}, tabMap = {}, media = {};
  const loaded = [];
  for (const ft of j.tabele || []) {
    const t = tabs.find(x => x.id === ft.id) || tabs.find(x => norm(x.name) === norm(ft.name));
    if (!t) { skipped.push(ft.name); continue; }
    tabMap[ft.id] = t.id;
    media[t.id] = t.fields.filter(f => MEDIA.includes(f.type)).map(f => f.id);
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
      const nr = { id: uid(), tabelId: t.id, data, seq: ++seq, created: r.created || Date.now(), updated: r.updated || Date.now() };
      if (r.pid) nr.pid = r.pid;
      recMap[r.id] = nr.id;
      return nr;
    });
    loaded.push({ t, recs, existing });
  }
  remapParents(loaded.flatMap(x => x.recs), recMap);
  const { files, fileMap } = importFiles(j, recMap, tabMap);
  for (const { t, recs, existing } of loaded) {
    for (const r of recs) remapFileValues(r, media[t.id], fileMap);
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
  if (files.length) await db.saveFiles(files);
  needMigration();
  await migrateImages();
  return { nT, nR, skipped };
}

// Înregistrările din subtabele trec pe noile id-uri ale master-ului (cele fără master încărcat rămân fără legătură).
function remapParents(recs, recMap) {
  for (const r of recs) if (r.pid) { if (recMap[r.pid]) r.pid = recMap[r.pid]; else delete r.pid; }
}

// Copie a unui tabel împreună cu subtabelele lui (toate nivelurile), în colecția cid (implicit aceeași).
// withData: se copiază și înregistrările (cu imaginile; valorile Parolă se re-criptează pentru colecția nouă).
// Întâi se citește și se pregătește totul; dacă ceva se oprește (ex. colecția nu e deblocată), nu se scrie nimic.
// -> tabelul nou sau null (oprit)
export async function duplicateTable(t, { withData = false, cid = t.colectieId, name = null } = {}) {
  const ids = await db.withSubtables(t.id);
  const src = (await Promise.all(ids.map(id => db.getTabel(id)))).filter(Boolean);
  const srcRecs = {};
  if (withData) {
    for (const x of src) {
      srcRecs[x.id] = (await db.listInreg(x.id)).map(r => ({ ...r, data: structuredClone(r.data) }));
      if (!(await recrypt(x, srcRecs[x.id], t.colectieId, cid))) return null;
    }
  }
  const dest = await db.listTabele(cid);
  const idMap = Object.fromEntries(src.map(x => [x.id, uid()]));
  const now = Date.now();
  const tabs = src.map(x => {
    const nt = { ...structuredClone(x), id: idMap[x.id], colectieId: cid, created: now };
    if (nt.parentTid) nt.parentTid = idMap[nt.parentTid] || '';
    if (!withData) nt.autoNext = {};
    return nt;
  });
  const used = dest.map(x => x.name);
  tabs[0].name = name || uniqueName(t.name + ' (copie)', used);
  tabs[0].order = dest.filter(x => !x.parentTid).length;
  used.push(tabs[0].name);
  for (const nt of tabs.slice(1)) { nt.name = uniqueName(nt.name, used); used.push(nt.name); }
  remapLookups(tabs, idMap);
  if (!withData) for (const nt of tabs) remapSelections(nt, null); // selecțiile fixe nu au înregistrări
  for (const nt of tabs) await db.saveTabel(nt);
  if (withData) {
    const recMap = {}, all = [], byTab = {};
    for (const x of src) {
      for (const r of srcRecs[x.id]) {
        const nr = { ...r, id: uid(), tabelId: idMap[x.id] };
        recMap[r.id] = nr.id;
        all.push(nr);
        (byTab[nr.tabelId] = byTab[nr.tabelId] || {})[r.id] = nr;
      }
    }
    for (const r of all) if (r.pid && recMap[r.pid]) r.pid = recMap[r.pid];
    for (const nt of tabs) if (remapSelections(nt, recMap)) await db.saveTabel(nt); // selecțiile fixe: id-urile noi
    for (const nt of tabs) if (byTab[nt.id]) await copyImages(nt, byTab[nt.id]);
    await db.saveInregMany(all);
  }
  return tabs[0];
}

// Mută un tabel (cu subtabelele lui) în altă colecție. Id-urile rămân aceleași, deci înregistrările, imaginile,
// machetele și legăturile („din alt tabel”, în ambele sensuri) rămân valabile; numele devine unic în destinație.
// Valorile Parolă se re-criptează cu cheia colecției noi. -> true | false (oprit, nimic schimbat)
export async function moveTable(t, cid) {
  if (t.colectieId === cid) return true;
  const ids = await db.withSubtables(t.id);
  const tabs = (await Promise.all(ids.map(id => db.getTabel(id)))).filter(Boolean);
  const changed = [];
  for (const x of tabs) {
    if (!x.fields.some(f => f.type === 'password')) continue;
    const recs = await db.listInreg(x.id);
    const before = JSON.stringify(recs.map(r => r.data));
    if (!(await recrypt(x, recs, t.colectieId, cid))) return false;
    if (JSON.stringify(recs.map(r => r.data)) !== before) changed.push(...recs);
  }
  const dest = await db.listTabele(cid);
  const used = dest.map(x => x.name);
  for (const x of tabs) {
    x.colectieId = cid;
    x.name = uniqueName(x.name, used);
    used.push(x.name);
  }
  tabs[0].order = dest.filter(x => !x.parentTid).length;
  for (const x of tabs) await db.saveTabel(x);
  if (changed.length) await db.saveInregMany(changed);
  // referințele către tabelele mutate (din orice colecție) primesc colecția și numele noi
  const all = await allTables();
  const dc = all.find(x => x.c.id === cid)?.c;
  for (const { tabs: list } of all) {
    for (const x of list) {
      let ch = false;
      for (const f of x.fields) {
        const L = f.lookup;
        const mt = L?.tid && tabs.find(y => y.id === L.tid);
        if (!mt) continue;
        L.cid = cid;
        if (L.names) L.names = { ...L.names, col: dc?.name || '', tab: mt.name };
        ch = true;
      }
      if (ch) await db.saveTabel(x);
    }
  }
  return true;
}

// Copie a structurii unei colecții (fără date), cu numele dat.
export async function duplicateCollection(cid, name) {
  const { json } = await exportCollection(cid, { structure: true, data: false });
  return createCollection(json, { name, withData: false });
}
