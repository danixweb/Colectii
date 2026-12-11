// Fișa unei înregistrări ca PDF: raportul cu sursa „o fișă pe înregistrare” (vechiul kind: 'print').
// Desenarea și paginarea sunt ale motorului de rapoarte (report.js): fiecare înregistrare e o „rulare” de la
// pagină nouă. Aici rămân macheta automată, copierea după un formular de ecran și numele vechi ale funcțiilor.
import { buildPdf } from './pdf.js';
import { generate, effectiveItems, normForm, printHOf } from './formview.js';
import { uid } from './format.js';
import { PAGES, pageGeom, normReport, renderReport } from './report.js';

export { PAGES, pageGeom };

// Înălțimea potrivită pe hârtie (rânduri de 6 mm).
export const printH = printHOf;

export function newPrintForm(name, t, layout = 1) {
  return { id: uid(), name, kind: 'print', page: 'A4P', margins: 12, cols: 12, rowH: 6, snap: true, items: generate(t, layout, 12, t.fields, 0, printH), known: t.fields.map(f => f.id) };
}
export const normPrint = normReport;

// Macheta de tipărire copiată după o machetă de ecran (proporțiile păstrate; un rând de 24 px ≈ 3,6 mm).
export function printFromScreen(sf, t, name) {
  const fm = newPrintForm(name, t);
  const kx = fm.cols / sf.cols, ky = (sf.rowH * 0.15) / fm.rowH;
  const q = v => Math.round(v * 4) / 4;
  fm.items = effectiveItems(normForm(sf), t).map(it => ({ ...structuredClone(it), id: uid(), x: q(it.x * kx), w: Math.max(0.25, q(it.w * kx)), y: q(it.y * ky), h: Math.max(1, q(it.h * ky)) }));
  return fm;
}

// Paginile (JPEG) pentru înregistrările date, fiecare începând pe o pagină nouă.
export async function renderSheets(t, recs, fm, { title = t.name, px } = {}) {
  return renderReport(t, normReport(fm), recs.map(r => [r]), { title, px, rowColors: true });
}

export async function makeSheetPdf(t, recs, fm, opts = {}) {
  const { pages, landscape } = await renderSheets(t, recs, fm, opts);
  return buildPdf(pages, landscape, opts.title || t.name);
}
