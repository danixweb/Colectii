// Fișa unei înregistrări ca PDF, după o machetă de tipărire (raport cu sursa „o fișă pe înregistrare”; vechiul kind: 'print').
// Macheta de tipărire: { page: 'A4P' | 'A4L', margins (mm), cols, rowH (mm), items } – elementele în unități de grilă,
// ca la ecran: o coloană = lățimea utilă / cols, un rând = rowH mm. Mărimile textului sunt în puncte tipografice.
// Subformularul (câmp Subtabel) devine un tabel cu înregistrările copil; dacă nu încape, crește în jos și împinge
// elementele de sub el, iar tabelul continuă pe pagina următoare (cu antetul repetat).
import { PX, FONT, buildPdf, pdfImage, loadImg } from './pdf.js';
import { show, getVal, isEmpty, computeTotals, childRows, subTable } from './fields.js';
import { imageRefs, urlOf } from './media.js';
import { subCols } from './subtable.js';
import { generate, effectiveItems, emptyStyle, normForm, printHOf } from './formview.js';
import { uid } from './format.js';
import { recordColors } from './rules.js';

export const PAGES = { A4P: [210, 297, 'A4 portret'], A4L: [297, 210, 'A4 vedere (landscape)'] };
const PT = 0.3528; // mm pe punct
const FOOT = 8;    // mm pentru subsol

export function pageGeom(fm) {
  const [pw, ph] = PAGES[fm.page] || PAGES.A4P;
  const m = Math.max(5, Math.min(30, +fm.margins || 12));
  const cw = pw - 2 * m, ch = ph - 2 * m - FOOT;
  return { pw, ph, m, cw, ch, colMm: cw / fm.cols, rowMm: +fm.rowH || 6 };
}

// Înălțimea potrivită pe hârtie (rânduri de 6 mm).
export const printH = printHOf;

export function newPrintForm(name, t, layout = 1) {
  return { id: uid(), name, kind: 'print', page: 'A4P', margins: 12, cols: 12, rowH: 6, snap: true, items: generate(t, layout, 12, t.fields, 0, printH), known: t.fields.map(f => f.id) };
}
export function normPrint(fm) {
  return normForm({ page: 'A4P', margins: 12, rowH: 6, ...fm, kind: 'report' });
}

// Macheta de tipărire copiată după o machetă de ecran (proporțiile păstrate; un rând de 24 px ≈ 3,6 mm).
export function printFromScreen(sf, t, name) {
  const fm = newPrintForm(name, t);
  const kx = fm.cols / sf.cols, ky = (sf.rowH * 0.15) / fm.rowH;
  const q = v => Math.round(v * 4) / 4;
  fm.items = effectiveItems(normForm(sf), t).map(it => ({ ...structuredClone(it), id: uid(), x: q(it.x * kx), w: Math.max(0.25, q(it.w * kx)), y: q(it.y * ky), h: Math.max(1, q(it.h * ky)) }));
  return fm;
}


// Paginile (JPEG) pentru înregistrările date, fiecare începând pe o pagină nouă.
export async function renderSheets(t, recs, fm, { title = t.name } = {}) {
  fm = normPrint(fm);
  const G = pageGeom(fm);
  const W = Math.round(G.pw * PX), H = Math.round(G.ph * PX);
  const mm = v => v * PX;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.textBaseline = 'top';
  const font = (pt, b, i) => { g.font = `${i ? 'italic ' : ''}${b ? '700 ' : ''}${Math.round(pt * PT * PX)}px ${FONT}`; };
  const wrap = (text, width) => {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const tl = line + word;
        if (g.measureText(tl).width <= width || !line.trim()) line = tl;
        else { out.push(line.trimEnd()); line = word.trimStart(); }
      }
      out.push(line.trimEnd());
    }
    return out;
  };
  const allPages = [];
  let pageImgs = [];
  for (const rec of recs) {
    // ---- așezare: operații de desenat pe o „bandă” continuă (y în px de la începutul zonei utile)
    const ops = [];
    const items = effectiveItems(fm, t).slice().sort((a, b) => a.y - b.y || a.x - b.x);
    const pushes = []; // [yUnități, px] – elementele de sub un subformular care a crescut coboară
    const shiftAt = y => pushes.reduce((s, [py, px]) => (y >= py - 1e-6 ? s + px : s), 0);
    const chPx = mm(G.ch);
    const rowColor = (() => { const rf = t.fields.find(f => f.rulesRow && f.rules?.length); return rf ? recordColors(t, rec, rf) : null; })();
    for (const it of items) {
      const f = it.kind === 'field' ? t.fields.find(x => x.id === it.fid) : null;
      if (it.kind === 'field' && !f) continue;
      if (!['field', 'text', 'line'].includes(it.kind)) continue; // controalele noi: în motorul rapoartelor (R6)
      const x = mm(it.x * G.colMm), w = mm(it.w * G.colMm), hh = mm(it.h * G.rowMm);
      let y = mm(it.y * G.rowMm) + shiftAt(it.y);
      const vs = { ...emptyStyle(), ...it.vs }, ls = { ...emptyStyle(), ...it.ls };
      const vpt = +vs.size > 0 ? +vs.size : 10, lpt = +ls.size > 0 ? +ls.size : 8;
      const pad = mm(1);

      if (f?.type === 'subtable') {
        const ct = subTable(f.sub.tid);
        const rows = ct ? childRows(f, rec) || [] : [];
        const cols = ct ? subCols(f, ct) : [];
        const lineH = mm(vpt * PT * 1.35);
        const rowHpx = lineH + 2 * pad;
        let yy = y;
        const label = it.showLabel !== false ? f.name : '';
        if (label) { ops.push({ y: yy, h: mm(lpt * PT * 1.4), draw: (y0) => { font(lpt, true, ls.i); g.fillStyle = ls.color || '#555'; g.fillText(label, x, y0); } }); yy += mm(lpt * PT * 1.4); }
        const cwid = w / Math.max(1, cols.length);
        const head = { h: rowHpx, draw: (y0) => {
          g.fillStyle = '#e6ecf4'; g.fillRect(x, y0, w, rowHpx);
          font(vpt * 0.9, true); g.fillStyle = '#111';
          cols.forEach((c, k) => g.fillText(c.name, x + k * cwid + pad, y0 + pad, cwid - 2 * pad));
          g.strokeStyle = '#b8c0cc'; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, rowHpx);
        } };
        // un rând se mută pe pagina următoare dacă nu încape; antetul se repetă acolo
        const place = (op) => {
          const p0 = Math.floor(yy / chPx), p1 = Math.floor((yy + op.h - 1) / chPx);
          if (p1 > p0) { yy = (p0 + 1) * chPx; ops.push({ ...head, y: yy }); yy += head.h; }
          ops.push({ ...op, y: yy }); yy += op.h;
        };
        place(head);
        rows.forEach((r, n) => place({ h: rowHpx, draw: (y0) => {
          if (n % 2) { g.fillStyle = '#f6f8fb'; g.fillRect(x, y0, w, rowHpx); }
          font(vpt * 0.9, false); g.fillStyle = '#111';
          cols.forEach((c, k) => g.fillText(show(c, getVal(ct, r, c)), x + k * cwid + pad, y0 + pad, cwid - 2 * pad));
          g.strokeStyle = '#d4dae3'; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, rowHpx);
        } }));
        if (!rows.length) place({ h: rowHpx, draw: (y0) => { font(vpt * 0.9, false, true); g.fillStyle = '#777'; g.fillText('(nicio înregistrare)', x + pad, y0 + pad); } });
        const tot = ct ? computeTotals(ct, rows) : [];
        for (const tt of tot) {
          const s = `${tt.field.name}: ${tt.items.map(([k, v]) => `${k} ${v}`).join('  ·  ')}`;
          place({ h: rowHpx, draw: (y0) => { font(vpt * 0.9, true); g.fillStyle = '#111'; g.textAlign = 'right'; g.fillText(s, x + w - pad, y0 + pad); g.textAlign = 'left'; } });
        }
        const used = yy - y;
        if (used > hh) pushes.push([it.y + it.h, used - hh]);
        continue;
      }

      // un element care ar trece peste marginea paginii începe pe pagina următoare
      const p0 = Math.floor(y / chPx), p1 = Math.floor((y + hh - 1) / chPx);
      if (p1 > p0 && hh < chPx) { const d = (p0 + 1) * chPx - y; y += d; pushes.push([it.y + 1e-3, d]); }

      let imgs = [];
      if (f && (f.type === 'photo' || f.type === 'signature')) imgs = (await Promise.all(imageRefs(rec.data[f.id]).map(r => urlOf(r, true).then(loadImg)))).filter(Boolean);
      const text = it.kind === 'text' ? it.text || '' : f ? (f.type === 'bool' ? (getVal(t, rec, f) ? '☑ Da' : '☐ Nu') : show(f, getVal(t, rec, f))) : '';
      ops.push({ y, h: hh, draw: (y0) => {
        g.save();
        g.beginPath(); g.rect(x, y0, w, hh); g.clip();
        if (it.kind === 'line') {
          g.strokeStyle = vs.color || '#888'; g.lineWidth = Math.max(1, mm(0.3));
          g.beginPath(); g.moveTo(x, y0 + hh / 2); g.lineTo(x + w, y0 + hh / 2); g.stroke();
          g.restore(); return;
        }
        if (vs.bg) { g.fillStyle = vs.bg; g.fillRect(x, y0, w, hh); }
        let vx = x + pad, vw = w - 2 * pad, vy = y0 + pad, vh = hh - 2 * pad;
        if (f && it.showLabel !== false) {
          font(lpt, ls.b || !ls.size, ls.i);
          const lh = mm(lpt * PT * 1.3);
          if (ls.bg) { g.fillStyle = ls.bg; g.fillRect(x, y0, it.labelPos === 'left' ? w * 0.35 : w, it.labelPos === 'left' ? hh : lh + pad); }
          g.fillStyle = ls.color || '#555';
          g.textAlign = ls.align || 'left';
          if (it.labelPos === 'left') {
            const lx = g.textAlign === 'right' ? x + w * 0.35 - pad : g.textAlign === 'center' ? x + w * 0.175 : x + pad;
            wrap(f.name, w * 0.35 - 2 * pad).forEach((l, n) => g.fillText(l, lx, y0 + pad + n * lh));
            vx = x + w * 0.35 + pad; vw = w * 0.65 - 2 * pad;
          } else {
            const lx = g.textAlign === 'right' ? x + w - pad : g.textAlign === 'center' ? x + w / 2 : x + pad;
            g.fillText(f.name, lx, y0 + pad);
            vy += lh; vh -= lh;
          }
          g.textAlign = 'left';
        }
        if (imgs.length) {
          // imaginile se pun separat în PDF (≈ 200 dpi), în casetele lor, una lângă alta
          const gap = mm(1), n = imgs.length, iw = (vw - gap * (n - 1)) / n;
          const fit = f.images?.pdf?.fit === 'cover' ? 'cover' : 'contain';
          imgs.forEach((im, k) => pageImgs.push({ im, fit, box: { x: G.m + (vx + k * (iw + gap)) / PX, y: G.m + vy / PX, w: iw / PX, h: vh / PX } }));
        } else if (!isEmpty(text)) {
          font(vpt, vs.b, vs.i);
          const lh = mm(vpt * PT * 1.3);
          const lines = wrap(text, vw).slice(0, Math.max(1, Math.floor(vh / lh)));
          const total = lines.length * lh;
          const ty = vs.valign === 'middle' ? vy + (vh - total) / 2 : vs.valign === 'bottom' ? vy + vh - total : vy;
          g.fillStyle = vs.color || '#111';
          g.textAlign = vs.align || 'left';
          const tx = g.textAlign === 'right' ? vx + vw : g.textAlign === 'center' ? vx + vw / 2 : vx;
          lines.forEach((l, n) => g.fillText(l, tx, ty + n * lh));
          g.textAlign = 'left';
        }
        g.restore();
        if (it.border) { g.strokeStyle = '#999'; g.lineWidth = 1; g.strokeRect(x + 0.5, y0 + 0.5, w - 1, hh - 1); }
      } });
    }
    // ---- pagini
    const nPages = Math.max(1, ...ops.map(o => Math.floor((o.y + Math.min(o.h, chPx) - 1) / chPx) + 1));
    for (let p = 0; p < nPages; p++) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      if (rowColor) { g.fillStyle = rowColor.bg; g.fillRect(0, 0, W, mm(3)); } // culoarea înregistrării: bandă sus
      g.translate(mm(G.m), mm(G.m));
      pageImgs = [];
      for (const o of ops) {
        if (Math.floor(o.y / chPx) !== p) continue;
        o.draw(o.y - p * chPx);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      font(7.5, false);
      g.fillStyle = '#777';
      g.fillText(title, mm(G.m), H - mm(G.m) - mm(3));
      if (nPages > 1) { g.textAlign = 'right'; g.fillText(`Pagina ${p + 1} / ${nPages}`, W - mm(G.m), H - mm(G.m) - mm(3)); g.textAlign = 'left'; }
      const jpg = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.9));
      const images = [];
      for (const q of pageImgs) images.push(await pdfImage(q.im, q.box, q.fit));
      allPages.push({ bytes: new Uint8Array(await jpg.arrayBuffer()), w: W, h: H, images });
    }
  }
  return { pages: allPages, landscape: (fm.page === 'A4L') };
}

export async function makeSheetPdf(t, recs, fm, opts = {}) {
  const { pages, landscape } = await renderSheets(t, recs, fm, opts);
  return buildPdf(pages, landscape, opts.title || t.name);
}
