// Spațiul ocupat: pe telefon (estimarea browserului) și pe fiecare colecție (date + imagini);
// recomprimarea imaginilor mari (făcute înainte de comprimarea automată sau păstrate la rezoluție mare).
import * as db from './db.js';
import { h, modal, toast, confirmBox } from './ui.js';
import { makeImage } from './media.js';
import { fmtSize } from './backup.js';

const BIG_BYTES = 400 * 1024;   // imagine „mare”: peste 400 KB…
const MAX_SIDE = 1280;          // …sau latura mai mare decât cea folosită la fotografiile noi

// -> { nTab, nRec, dataBytes, nImg, imgBytes, nBig }
export async function collectionUsage(cid) {
  const tabs = await db.listTabele(cid);
  const u = { nTab: tabs.filter(t => !t.parentTid).length, nRec: 0, dataBytes: 0, nImg: 0, imgBytes: 0, nBig: 0 };
  for (const t of tabs) {
    const recs = await db.listInreg(t.id);
    u.nRec += recs.length;
    u.dataBytes += new Blob([JSON.stringify(recs)]).size;
    const photo = new Set(t.fields.filter(f => f.type === 'photo').map(f => f.id));
    for (const f of await db.listFilesTable(t.id)) {
      u.nImg++;
      u.imgBytes += (f.blob?.size || 0) + (f.thumb?.size || 0);
      if (photo.has(f.fid) && isBig(f)) u.nBig++;
    }
  }
  return u;
}
const isBig = f => (f.blob?.size || 0) > BIG_BYTES || Math.max(f.w || 0, f.h || 0) > MAX_SIDE;

// Recomprimă imaginile mari ale colecției (doar câmpurile Imagine; semnăturile rămân).
// O imagine se înlocuiește doar dacă devine cu cel puțin 10% mai mică. -> { n, saved }
export async function recompressImages(cid, { onProgress } = {}) {
  const list = [];
  for (const t of await db.listTabele(cid)) {
    const photo = new Set(t.fields.filter(f => f.type === 'photo').map(f => f.id));
    for (const f of await db.listFilesTable(t.id)) if (photo.has(f.fid) && f.blob && isBig(f)) list.push(f);
  }
  let n = 0, saved = 0;
  for (const [i, f] of list.entries()) {
    onProgress?.(i / list.length);
    try {
      const img = await makeImage(f.blob, MAX_SIDE, 0.75);
      if (!img.blob || img.blob.size > f.blob.size * 0.9) continue;
      saved += f.blob.size - img.blob.size + Math.max(0, (f.thumb?.size || 0) - img.thumb.size);
      await db.saveFile({ ...f, blob: img.blob, thumb: img.thumb, w: img.w, h: img.h, mime: img.mime });
      n++;
    } catch { /* imagine care nu se poate citi: rămâne cum e */ }
  }
  onProgress?.(1);
  return { n, saved };
}

const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const bar = (frac, cls = '') => h('div', { class: 'ubar ' + cls }, h('i', { style: `width: ${Math.min(100, Math.max(frac > 0 ? 1 : 0, frac * 100)).toFixed(1)}%` }));

// Fereastra „Spațiu ocupat”.
export async function storageScreen() {
  const body = h('div', { class: 'stack usage' }, h('p', { class: 'muted' }, 'Calculez…'));
  const draw = async () => {
    const est = navigator.storage?.estimate ? await navigator.storage.estimate().catch(() => null) : null;
    const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => false) : false;
    const cols = await db.listColectii();
    const rows = [];
    for (const c of cols) rows.push({ c, u: await collectionUsage(c.id) });
    rows.sort((a, b) => (b.u.dataBytes + b.u.imgBytes) - (a.u.dataBytes + a.u.imgBytes));
    const total = rows.reduce((s, r) => s + r.u.dataBytes + r.u.imgBytes, 0) || 1;
    body.replaceChildren(...[
      est ? h('div', { class: 'ucard' },
        h('div', { class: 'urow' }, h('b', { class: 'grow' }, 'Pe telefon'), h('span', {}, `${fmtSize(est.usage || 0)} folosiți`)),
        bar((est.usage || 0) / (est.quota || 1)),
        h('div', { class: 'muted small' }, `Mai sunt disponibili aproximativ ${fmtSize(Math.max(0, (est.quota || 0) - (est.usage || 0)))} pentru aplicație.`),
        persisted ? null : h('div', { class: 'muted small' }, 'Browserul poate șterge datele dacă telefonul rămâne fără spațiu: păstrează copii în Google Drive sau în fișiere.'))
        : h('p', { class: 'muted' }, 'Browserul nu arată spațiul disponibil.'),
      ...rows.map(({ c, u }) => {
        const all = u.dataBytes + u.imgBytes;
        return h('div', { class: 'ucard' },
          h('div', { class: 'urow' }, h('b', { class: 'grow' }, c.name), h('span', {}, fmtSize(all))),
          bar(all / total, 'col'),
          h('div', { class: 'muted small' },
            `${pl(u.nTab, 'tabel', 'tabele')} · ${pl(u.nRec, 'înregistrare', 'înregistrări')} (${fmtSize(u.dataBytes)})`
            + (u.nImg ? ` · ${pl(u.nImg, 'imagine', 'imagini')} (${fmtSize(u.imgBytes)})` : ' · fără imagini')),
          u.nBig ? h('button', {
            type: 'button', class: 'btn ghost sm', onclick: async e => {
              if (!(await confirmBox(`Recomprimi ${u.nBig} ${u.nBig === 1 ? 'imagine mare' : 'imagini mari'} din „${c.name}” la ${MAX_SIDE} px (calitatea fotografiilor noi)? Imaginile originale se înlocuiesc.`, 'Recomprimă'))) return;
              const b = e.target; b.disabled = true;
              const r = await recompressImages(c.id, { onProgress: f => { b.textContent = `Recomprim… ${Math.round(f * 100)}%`; } });
              toast(r.n ? `${r.n} ${r.n === 1 ? 'imagine recomprimată' : 'imagini recomprimate'}: ${fmtSize(r.saved)} eliberați` : 'Imaginile nu se mai pot micșora');
              draw();
            },
          }, `Recomprimă imaginile mari (${u.nBig})`) : null);
      }),
      rows.length ? null : h('p', { class: 'muted' }, 'Nicio colecție.'),
    ].filter(Boolean));
  };
  draw();
  return modal({ title: 'Spațiu ocupat', body, buttons: [{ label: 'Închide', value: true, cls: 'primary' }] });
}
