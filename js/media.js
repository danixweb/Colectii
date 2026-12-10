// Imaginile câmpurilor „Imagine”: oricâte pe câmp, păstrate ca Blob în store-ul „fisiere”;
// în înregistrare rămâne lista id-urilor lor (în ordinea afișată).
// Valorile vechi (imaginea ca text „data:image…”) se afișează în continuare și se mută în „fisiere”
// la pornire (migrateImages) sau la următoarea salvare a înregistrării (persistImages).
import * as db from './db.js';
import { uid } from './format.js';

// Mărimea imaginilor în PDF (mm): presetări pentru A4 portret / vedere și „Personalizat”
export const PDF_PRESETS = [
  ['thumb', 'Miniatură 20 × 20 mm', 20, 20],
  ['small', 'Mică 40 × 30 mm', 40, 30],
  ['medium', 'Medie 60 × 45 mm', 60, 45],
  ['p-half', 'A4 portret – ½ lățime (90 × 68 mm)', 90, 68],
  ['p-full', 'A4 portret – lățime întreagă (186 × 140 mm)', 186, 140],
  ['l-third', 'A4 vedere – ⅓ lățime (88 × 66 mm)', 88, 66],
  ['l-half', 'A4 vedere – ½ lățime (133 × 100 mm)', 133, 100],
  ['l-full', 'A4 vedere – lățime întreagă (273 × 180 mm)', 273, 180],
  ['custom', 'Personalizat', null, null],
];
// Mărimea (mm) pentru setările PDF ale unui câmp: { w, h }
export function pdfSize(f) {
  const p = f.images?.pdf || {};
  const pr = PDF_PRESETS.find(x => x[0] === p.preset);
  if (pr && pr[2]) return { w: pr[2], h: pr[3] };
  return { w: Math.max(5, +p.w || 40), h: Math.max(5, +p.h || 30) };
}

const isData = r => typeof r === 'string' && r.startsWith('data:');
// Lista imaginilor unei valori: id-uri de fișiere sau (vechi) texte „data:image…”
export const imageRefs = v => (Array.isArray(v) ? v : v ? [v] : []).filter(r => typeof r === 'string' && r);

const pending = new Map(); // id -> imagine nouă, încă nesalvată { id, blob, thumb, w, h, mime }
const urls = new Map();    // cheie -> object URL

// Fișier → imagine redimensionată (max px pe latura mare) + miniatură. -> { blob, thumb, w, h, mime }
export async function makeImage(file, max = 1280, q = 0.75) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const draw = (m, quality) => {
      const k = Math.min(1, m / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return new Promise(res => c.toBlob(b => res({ b, w: c.width, h: c.height }), 'image/jpeg', quality));
    };
    const big = await draw(max, q), small = await draw(240, 0.7);
    return { blob: big.b, thumb: small.b, w: big.w, h: big.h, mime: 'image/jpeg' };
  } finally { URL.revokeObjectURL(src); }
}

// Imagine nouă (nesalvată): primește un id care se pune în valoarea câmpului.
export function addPending(img) {
  const id = uid();
  pending.set(id, { ...img, id, created: Date.now() });
  return id;
}
export function dropPending(id) { pending.delete(id); }
export const isPending = id => pending.has(id);

export async function fileOf(ref) {
  if (isData(ref)) return null;
  return pending.get(ref) || await db.getFile(ref) || null;
}

// URL pentru afișare (miniatură sau imaginea întreagă). null dacă imaginea lipsește.
export async function urlOf(ref, full = false) {
  if (isData(ref)) return ref;
  const key = ref + (full ? '' : '#t');
  if (urls.has(key)) return urls.get(key);
  const f = await fileOf(ref);
  const b = f && (full ? f.blob : f.thumb || f.blob);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(key, u);
  return u;
}

// Imaginea „text” veche -> Blob (sincron).
export function dataToBlob(s) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(s);
  if (!m) return null;
  const mime = m[1] || 'image/jpeg';
  if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: mime });
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

const photoFields = t => t.fields.filter(f => f.type === 'photo');

// Înainte de salvarea unei înregistrări: imaginile noi și cele vechi („data:”) devin fișiere ale înregistrării,
// iar imaginile altei înregistrări (ex. după „Duplică înregistrarea”) se copiază. Întoarce datele cu id-urile finale.
// După salvare, cleanupImages șterge fișierele înregistrării care nu mai sunt folosite.
export async function persistImages(t, recId, data) {
  const out = { ...data };
  const save = [];
  for (const f of photoFields(t)) {
    const refs = imageRefs(data[f.id]);
    if (!refs.length) continue;
    const ids = [];
    for (const r of refs) {
      if (isData(r)) {
        const blob = dataToBlob(r);
        if (!blob) continue;
        const id = uid();
        save.push({ id, tabelId: t.id, recId, fid: f.id, blob, mime: blob.type, created: Date.now() });
        ids.push(id);
      } else if (pending.has(r)) {
        const p = pending.get(r);
        save.push({ ...p, tabelId: t.id, recId, fid: f.id });
        ids.push(r);
      } else {
        const ex = await db.getFile(r);
        if (!ex) continue; // imagine dispărută
        if (ex.recId === recId) { ids.push(r); continue; }
        const id = uid(); // aparține altei înregistrări: copie proprie
        save.push({ ...ex, id, tabelId: t.id, recId, fid: f.id, created: Date.now() });
        ids.push(id);
      }
    }
    out[f.id] = ids.length ? ids : null;
  }
  if (save.length) await db.saveFiles(save);
  for (const s of save) pending.delete(s.id);
  return out;
}

export async function cleanupImages(t, recId, data) {
  const used = new Set(photoFields(t).flatMap(f => imageRefs(data[f.id])));
  const extra = (await db.listFilesRec(recId)).filter(f => !used.has(f.id)).map(f => f.id);
  if (extra.length) await db.deleteFiles(extra);
}

// Copiază imaginile înregistrărilor copiate (duplicare tabel): recMap = idVechi -> înregistrarea nouă (data se modifică).
export async function copyImages(t, recMap) {
  const save = [];
  for (const [oldId, nr] of Object.entries(recMap)) {
    const files = await db.listFilesRec(oldId);
    if (!files.length) continue;
    const map = {};
    for (const f of files) { const id = uid(); map[f.id] = id; save.push({ ...f, id, tabelId: t.id, recId: nr.id, created: Date.now() }); }
    for (const pf of photoFields(t)) {
      const v = nr.data[pf.id];
      if (Array.isArray(v)) nr.data[pf.id] = v.map(x => map[x] || x);
    }
  }
  if (save.length) await db.saveFiles(save);
}

// O singură dată (și după încărcarea unor fișiere vechi): imaginile „data:” din înregistrări se mută în „fisiere”.
// Înainte, înregistrările atinse se păstrează neschimbate într-o copie de siguranță (fișier „__rezerva” în „fisiere”).
// -> numărul de imagini mutate
// Marcaj: migrarea s-a făcut; se șterge (needMigration) când se încarcă date din fișiere vechi.
const MIGR_KEY = 'colectii.imgMigrated';
export const needMigration = () => { try { localStorage.removeItem(MIGR_KEY); } catch { /* ignorat */ } };
export async function migrateImages() {
  try { if (localStorage.getItem(MIGR_KEY)) return 0; } catch { /* ignorat */ }
  let moved = 0;
  for (const c of await db.listColectii()) {
    for (const t of await db.listTabele(c.id)) {
      const pfs = photoFields(t);
      if (!pfs.length) continue;
      const recs = (await db.listInreg(t.id)).filter(r => pfs.some(f => imageRefs(r.data?.[f.id]).some(isData)));
      if (!recs.length) continue;
      const backup = new Blob([JSON.stringify({ saved: new Date().toISOString(), colectie: c.name, tabel: t.name, tabelId: t.id, records: recs })], { type: 'application/json' });
      await db.saveFile({ id: `rezerva-imagini-${t.id}-${Date.now()}`, tabelId: '__rezerva', recId: '__rezerva', fid: '', blob: backup, mime: 'application/json', created: Date.now() });
      for (const r of recs) {
        const n = pfs.reduce((k, f) => k + imageRefs(r.data[f.id]).filter(isData).length, 0);
        const data = await persistImages(t, r.id, r.data);
        await db.saveInreg({ ...r, data });
        moved += n;
      }
    }
  }
  try { localStorage.setItem(MIGR_KEY, '1'); } catch { /* ignorat */ }
  return moved;
}
