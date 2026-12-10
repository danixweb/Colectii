// Export PDF generat în aplicație (funcționează și pe telefon, unde tipărirea nu e disponibilă în aplicația instalată).
// Paginile A4 se desenează pe canvas cu fonturile sistemului (diacriticele ies corect)
// și se pun ca imagini JPEG într-un fișier PDF scris aici, fără bibliotecă.
import { show, getVal, computeTotals, ftype } from './fields.js';
import { recordColors } from './rules.js';

export const PX = 5;                       // pixeli pe milimetru (~127 dpi)
const PT = 0.3528 * PX;             // pixeli pe punct tipografic
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const NUM_TYPES = ['int', 'decimal', 'currency', 'formula', 'autonumber'];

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
  const cols = [{ name: '#', num: true }, ...fields.map(f => ({ name: f.name, num: NUM_TYPES.includes(ftype(f)), f }))];
  const cellText = (c, r, i) => {
    if (!c.f) return String(i + 1);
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
  const sum = widths.reduce((a, b) => a + b, 0);
  widths = widths.map(w => (w * cw) / sum);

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
  data.forEach((row, i) => {
    const lines = cellLines(row, false);
    const hh = rowH(lines);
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
  for (const [pi, p] of pages.entries()) {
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
    out.push({ bytes: new Uint8Array(await blob.arrayBuffer()), w: W, h: H });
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
  // 1 catalog, 2 pagini, 3 info, apoi câte 3 obiecte pe pagină: pagină, conținut, imagine
  const pageId = i => 4 + i * 3;
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`));
  obj(3, () => push(`<< /Title ${pdfText(title)} /Producer ${pdfText('Colecții')} >>`));
  pages.forEach((p, i) => {
    const id = pageId(i);
    // fiecare pagină cu orientarea ei (subtabelele pot avea altă orientare decât lista)
    const [pw, ph] = p.w > p.h ? [Math.max(pw0, ph0), Math.min(pw0, ph0)] : [Math.min(pw0, ph0), Math.max(pw0, ph0)];
    const content = `q ${pw.toFixed(2)} 0 0 ${ph.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`));
    obj(id + 1, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push('\nendstream'); });
    obj(id + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
      push(p.bytes);
      push('\nendstream');
    });
  });
  const total = 4 + n * 3;
  const xref = size;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// subs: subtabelele incluse [{ ct, rows, fields }] – fiecare continuă pe pagini noi, după lista principală.
export async function makeListPdf(t, rows, fields, { title, meta, footer, subs = [] }) {
  const totals = computeTotals(t, rows).filter(x => fields.includes(x.field));
  const { pages, landscape } = await renderPdfPages({ title, meta, footer, fields, rows, t, totals });
  for (const s of subs) {
    if (!s.rows.length) continue;
    const st = computeTotals(s.ct, s.rows).filter(x => s.fields.includes(x.field));
    const r = await renderPdfPages({ title: `${title} › ${s.ct.name}`, meta: `${s.rows.length} înregistrări`, footer, fields: s.fields, rows: s.rows, t: s.ct, totals: st });
    pages.push(...r.pages);
  }
  return buildPdf(pages, landscape, title);
}
