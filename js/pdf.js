// Export PDF generat în aplicație (funcționează și pe telefon, unde tipărirea nu e disponibilă în aplicația instalată).
// Paginile A4 se desenează pe canvas cu fonturile sistemului (diacriticele ies corect)
// și se pun ca imagini JPEG într-un fișier PDF scris aici, fără bibliotecă.
import { show, getVal, computeTotals, ftype } from './fields.js';
import { recordColors } from './rules.js';
import { imageRefs, urlOf, pdfSize } from './media.js';

export const PX = 5;                       // pixeli pe milimetru (~127 dpi)
const PT = 0.3528 * PX;             // pixeli pe punct tipografic
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const NUM_TYPES = ['int', 'decimal', 'currency', 'formula', 'autonumber'];
const IMG_TYPES = ['photo', 'signature'];
const DPI = 200; // imaginile se pun separat în PDF, la rezoluție mai mare decât textul paginii

export const loadImg = src => new Promise(res => { if (!src) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });

// O imagine pentru PDF: JPEG la ~200 dpi, pentru caseta dată (mm). fit: 'contain' (întreagă) | 'cover' (decupată).
// -> { bytes, pw, ph, x, y, w, h } (x, y, w, h în mm: zona ocupată efectiv, centrată în casetă)
export async function pdfImage(im, box, fit = 'contain') {
  const k = Math.min(im.width / box.w, im.height / box.h);
  let w = box.w, h = box.h, sx = 0, sy = 0, sw = im.width, sh = im.height;
  if (fit === 'cover') { sw = box.w * k; sh = box.h * k; sx = (im.width - sw) / 2; sy = (im.height - sh) / 2; }
  else { const s = Math.min(box.w / im.width, box.h / im.height); w = im.width * s; h = im.height * s; }
  const pw = Math.max(1, Math.min(2400, Math.round((w / 25.4) * DPI), Math.round(sw))), ph = Math.max(1, Math.round(pw * (h / w)));
  const c = document.createElement('canvas');
  c.width = pw; c.height = ph;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, pw, ph);
  g.drawImage(im, sx, sy, sw, sh, 0, 0, pw, ph);
  const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), pw, ph, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// Setările unei coloane de imagini în PDF-ul listei (mm): mărimea unei imagini, câte pe rând.
function imgCol(f) {
  const s = pdfSize(f);
  const p = f.images?.pdf || {};
  return { w: s.w, h: s.h, fit: p.fit === 'cover' ? 'cover' : 'contain', per: Math.max(1, +p.perRow || 1), gap: 1.5 };
}

// Desenează paginile. Întoarce [{ canvas-urile sunt convertite imediat în JPEG }] = [{ bytes, w, h }]
export async function renderPdfPages({ title, meta, footer, fields, rows, t, totals }) {
  const landscape = fields.length > 6;
  const W = Math.round((landscape ? 297 : 210) * PX), H = Math.round((landscape ? 210 : 297) * PX);
  const M = 12 * PX, FOOT = 8 * PX;
  const cw = W - 2 * M;
  const fs = 9 * PT, fsSmall = 7.5 * PT, fsTitle = 15 * PT;
  const LH = Math.round(fs * 1.3), padX = 2 * PX, padY = 1.2 * PX;

  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.textBaseline = 'top';
  const font = (size, bold) => { g.font = `${bold ? '600 ' : ''}${Math.round(size)}px ${FONT}`; };

  // --- celule
  const cols = [{ name: '#', num: true }, ...fields.map(f => ({ name: f.name, num: NUM_TYPES.includes(ftype(f)), f, img: IMG_TYPES.includes(f.type) ? imgCol(f) : null }))];
  const cellText = (c, r, i) => {
    if (!c.f) return String(i + 1);
    if (c.img) return '';
    const v = getVal(t, r, c.f);
    if (c.f.type === 'bool' && c.f.boolStyle === 'checkbox') return v === true ? '✓' : '';
    return show(c.f, v);
  };
  const data = rows.map((r, i) => cols.map(c => cellText(c, r, i)));

  // --- lățimi: după conținut (eșantion), apoi potrivite la lățimea paginii
  font(fs, false);
  const sample = data.length > 400 ? data.filter((_, i) => i % Math.ceil(data.length / 400) === 0) : data;
  let widths = cols.map((c, k) => {
    font(fs, true);
    let w = g.measureText(c.name).width;
    font(fs, false);
    for (const row of sample) w = Math.max(w, g.measureText(row[k]).width);
    return Math.min(Math.max(w + 2 * padX, 8 * PX), cw * 0.45);
  });
  // coloanele de imagini au lățimea din setările câmpului (micșorate împreună dacă nu încap); restul împart ce rămâne
  const imgW = c => (c.img.per * c.img.w + (c.img.per - 1) * c.img.gap + 4) * PX;
  const fixedW = (c, k) => (c.img ? imgW(c) : k === 0 ? widths[0] : 0); // coloana „#” rămâne îngustă
  let fixed = cols.reduce((s, c, k) => s + fixedW(c, k), 0);
  const kImg = fixed > cw * 0.7 ? (cw * 0.7) / fixed : 1;
  if (kImg < 1) { for (const c of cols) if (c.img) { c.img = { ...c.img, w: c.img.w * kImg, h: c.img.h * kImg }; } fixed = cols.reduce((s, c, k) => s + fixedW(c, k), 0); }
  const sum = widths.reduce((a, b, k) => a + (cols[k].img || k === 0 ? 0 : b), 0) || 1;
  widths = widths.map((w, k) => (cols[k].img ? imgW(cols[k]) : k === 0 ? w : (w * (cw - fixed)) / sum));

  // --- împărțire pe rânduri de text
  function wrap(text, width) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const tryLine = line + word;
        if (g.measureText(tryLine).width <= width || !line.trim()) {
          // cuvânt mai lung decât coloana: se rupe pe litere
          if (g.measureText(tryLine).width > width && !line.trim()) {
            let chunk = '';
            for (const ch of word) {
              if (g.measureText(chunk + ch).width > width && chunk) { out.push(chunk); chunk = ''; }
              chunk += ch;
            }
            line = chunk;
          } else line = tryLine;
        } else { out.push(line.trimEnd()); line = word.trimStart(); }
      }
      out.push(line.trimEnd());
    }
    return out;
  }
  const maxLines = Math.floor((H - 2 * M - FOOT - 4 * LH) / LH);
  const cellLines = (row, bold) => {
    font(fs, bold);
    return row.map((txt, k) => wrap(txt, widths[k] - 2 * padX).slice(0, maxLines));
  };
  const headLines = cellLines(cols.map(c => c.name), true);
  const rowH = lines => Math.max(1, ...lines.map(l => l.length)) * LH + 2 * padY;
  const headH = rowH(headLines);
  // înălțimea imaginilor unui rând (px): rândurile de imagini din celulă; un rând nu depășește o pagină
  const imgsH = r => Math.max(0, ...cols.map(c => {
    if (!c.img) return 0;
    const n = imageRefs(r.data[c.f.id]).length;
    return n ? Math.ceil(n / c.img.per) * (c.img.h + c.img.gap) * PX - c.img.gap * PX + 2 * padY : 0;
  }));

  // --- paginare
  const pages = [];
  let page = null, y = 0;
  const newPage = first => {
    page = { items: [] };
    pages.push(page);
    y = M;
    if (first) {
      page.items.push({ kind: 'title', y });
      y += fsTitle * 1.35 + fsSmall * 1.6 + 3 * PX;
    }
  };
  const bottom = H - M - FOOT;
  newPage(true);
  page.items.push({ kind: 'head', y }); y += headH;
  const maxRow = bottom - M - headH - 4 * PX;
  data.forEach((row, i) => {
    const lines = cellLines(row, false);
    const hh = Math.min(maxRow, Math.max(rowH(lines), imgsH(rows[i])));
    if (y + hh > bottom) { newPage(false); page.items.push({ kind: 'head', y }); y += headH; }
    page.items.push({ kind: 'row', y, i, lines, h: hh });
    y += hh;
  });
  if (totals.length) {
    font(fs, false);
    const totLines = totals.map(x => wrap(`${x.field.name}: ${x.items.map(([k, v]) => `${k} ${v}`).join('  ·  ')}`, cw));
    if (y + 3 * LH > bottom) newPage(false);
    y += 3 * PX;
    page.items.push({ kind: 'tothead', y }); y += LH * 1.3;
    for (const lines of totLines) {
      if (y + lines.length * LH > bottom) newPage(false);
      page.items.push({ kind: 'tot', y, lines });
      y += lines.length * LH + 1 * PX;
    }
  }

  // --- desenare, pagină cu pagină (fiecare devine imediat JPEG, ca să nu țină multă memorie)
  const xs = widths.reduce((a, w, k) => { a.push(a[k] + w); return a; }, [M]);
  // culoarea pe toată înregistrarea (regulile câmpului cu „Se aplică înregistrării”)
  const rowF = t?.fields.find(f => f.rulesRow && f.rules?.length);
  const drawCells = (lines, yy, hh, bold, fg = null) => {
    font(fs, bold);
    lines.forEach((ls, k) => {
      const num = cols[k].num;
      g.textAlign = num ? 'right' : 'left';
      const x = num ? xs[k + 1] - padX : xs[k] + padX;
      g.fillStyle = fg || (k === 0 && !bold ? '#777' : '#111');
      ls.forEach((l, n) => g.fillText(l, x, yy + padY + n * LH));
    });
    g.textAlign = 'left';
    g.strokeStyle = '#b8c0cc';
    g.lineWidth = 1;
    g.strokeRect(M + 0.5, yy + 0.5, cw - 1, hh);
    for (let k = 1; k < cols.length; k++) { g.beginPath(); g.moveTo(Math.round(xs[k]) + 0.5, yy); g.lineTo(Math.round(xs[k]) + 0.5, yy + hh); g.stroke(); }
  };
  const out = [];
  let pending = [];
  for (const [pi, p] of pages.entries()) {
    pending = [];
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    for (const it of p.items) {
      if (it.kind === 'title') {
        g.fillStyle = '#111'; font(fsTitle, true); g.fillText(title, M, it.y);
        g.fillStyle = '#555'; font(fsSmall, false); g.fillText(meta, M, it.y + fsTitle * 1.35);
      } else if (it.kind === 'head') {
        g.fillStyle = '#e6ecf4'; g.fillRect(M, it.y, cw, headH);
        drawCells(headLines, it.y, headH, true);
      } else if (it.kind === 'row') {
        const rc = rowF ? recordColors(t, rows[it.i], rowF) : null;
        if (rc) { g.fillStyle = rc.bg; g.fillRect(M, it.y, cw, it.h); } else if (it.i % 2) { g.fillStyle = '#f6f8fb'; g.fillRect(M, it.y, cw, it.h); }
        drawCells(it.lines, it.y, it.h, false, rc?.fg);
        // imaginile rândului: puse separat în PDF (la rezoluție mai mare), în casetele lor
        cols.forEach((c, k) => {
          if (!c.img) return;
          imageRefs(rows[it.i].data[c.f.id]).forEach((ref, n) => {
            const col = n % c.img.per, line = Math.floor(n / c.img.per);
            const x = xs[k] / PX + 2 + col * (c.img.w + c.img.gap), y = (it.y + padY) / PX + line * (c.img.h + c.img.gap);
            if ((y + c.img.h) * PX > it.y + it.h + 1) return; // nu încape (rând plafonat la o pagină)
            pending.push({ ref, box: { x, y, w: c.img.w, h: c.img.h }, fit: c.img.fit });
          });
        });
      } else if (it.kind === 'tothead') {
        g.fillStyle = '#111'; font(fs * 1.15, true); g.fillText('Totaluri', M, it.y);
      } else if (it.kind === 'tot') {
        g.fillStyle = '#111'; font(fs, false);
        it.lines.forEach((l, n) => g.fillText(l, M, it.y + n * LH));
      }
    }
    // subsol
    g.fillStyle = '#777'; font(fsSmall, false);
    g.fillText(footer, M, H - M - fsSmall);
    g.textAlign = 'right';
    g.fillText(`Pagina ${pi + 1} / ${pages.length}`, W - M, H - M - fsSmall);
    g.textAlign = 'left';
    const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.88));
    const images = [];
    for (const q of pending) {
      const im = await loadImg(await urlOf(q.ref, true));
      if (im) images.push(await pdfImage(im, q.box, q.fit));
    }
    out.push({ bytes: new Uint8Array(await blob.arrayBuffer()), w: W, h: H, images });
  }
  return { pages: out, landscape };
}

// ---- Scriere PDF: o imagine JPEG pe fiecare pagină A4
const latin1 = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xFF; return b; };
// text cu diacritice în metadate: UTF-16BE hex
const pdfText = s => '<FEFF' + [...String(s)].map(ch => {
  const c = ch.codePointAt(0);
  const hx = n => n.toString(16).padStart(4, '0');
  if (c < 0x10000) return hx(c);
  const v = c - 0x10000;
  return hx(0xD800 + (v >> 10)) + hx(0xDC00 + (v & 0x3FF));
}).join('').toUpperCase() + '>';

export function buildPdf(pages, landscape, title) {
  const pw0 = landscape ? 841.89 : 595.28, ph0 = landscape ? 595.28 : 841.89;
  const parts = [];
  const offsets = [];
  let size = 0;
  const push = p => { const b = typeof p === 'string' ? latin1(p) : p; parts.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // 1 catalog, 2 pagini, 3 info, apoi pe fiecare pagină: pagina, conținutul, imaginea paginii și imaginile ei separate
  const ids = [];
  let next = 4;
  for (const p of pages) { ids.push(next); next += 3 + (p.images?.length || 0); }
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${ids.map(id => `${id} 0 R`).join(' ')}] >>`));
  obj(3, () => push(`<< /Title ${pdfText(title)} /Producer ${pdfText('Colecții')} >>`));
  const img = (id, w, h, bytes) => obj(id, () => {
    push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
    push(bytes);
    push('\nendstream');
  });
  pages.forEach((p, i) => {
    const id = ids[i];
    // fiecare pagină cu orientarea ei (subtabelele pot avea altă orientare decât lista)
    const [pw, ph] = p.w > p.h ? [Math.max(pw0, ph0), Math.min(pw0, ph0)] : [Math.min(pw0, ph0), Math.max(pw0, ph0)];
    const k = 72 / 25.4; // puncte pe mm
    const extra = p.images || [];
    const content = `q ${pw.toFixed(2)} 0 0 ${ph.toFixed(2)} 0 0 cm /Im0 Do Q`
      + extra.map((m, j) => `\nq ${(m.w * k).toFixed(2)} 0 0 ${(m.h * k).toFixed(2)} ${(m.x * k).toFixed(2)} ${(ph - (m.y + m.h) * k).toFixed(2)} cm /Im${j + 1} Do Q`).join('');
    const xo = [`/Im0 ${id + 2} 0 R`, ...extra.map((_, j) => `/Im${j + 1} ${id + 3 + j} 0 R`)].join(' ');
    obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources << /XObject << ${xo} >> >> /Contents ${id + 1} 0 R >>`));
    obj(id + 1, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push('\nendstream'); });
    img(id + 2, p.w, p.h, p.bytes);
    extra.forEach((m, j) => img(id + 3 + j, m.pw, m.ph, m.bytes));
  });
  const total = next;
  const xref = size;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// subs: subtabelele incluse [{ ct, rows, fields }] – fiecare continuă pe pagini noi, după lista principală.
export async function makeListPdf(t, rows, fields, opts) {
  const { pages, landscape } = await listPdfPages(t, rows, fields, opts);
  return buildPdf(pages, landscape, opts.title);
}
export async function listPdfPages(t, rows, fields, { title, meta, footer, subs = [] }) {
  const totals = computeTotals(t, rows).filter(x => fields.includes(x.field));
  const { pages, landscape } = await renderPdfPages({ title, meta, footer, fields, rows, t, totals });
  for (const s of subs) {
    if (!s.rows.length) continue;
    const st = computeTotals(s.ct, s.rows).filter(x => s.fields.includes(x.field));
    const r = await renderPdfPages({ title: `${title} › ${s.ct.name}`, meta: `${s.rows.length} înregistrări`, footer, fields: s.fields, rows: s.rows, t: s.ct, totals: st });
    pages.push(...r.pages);
  }
  return { pages, landscape };
}
