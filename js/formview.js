// Formularele create pentru un tabel (macheta pentru ecran): modelul, generarea automată și așezarea pe grilă.
// Formular: { id, name, kind: 'screen', cols, rowH, snap, items, known }
//   cols = coloanele grilei (lățime de referință 360 px); rowH = înălțimea unui rând al grilei, în px;
//   snap = elementele se așază pe liniile grilei (altfel pe un sfert de celulă);
//   known = câmpurile tabelului la ultima salvare (câmpurile adăugate după aceea apar la finalul machetei).
// Element: { id, kind: 'field' | 'text' | 'line' | 'calc' | 'check' | 'image' | 'rect' | 'pagebreak' | 'subform' | 'chart', fid, text, x, y, w, h (unități de grilă, multipli de 1/4),
//   showLabel, labelPos: 'top' | 'left', ls: stilul numelui, vs: stilul valorii, border }
//   stil: { size (px, '' = implicit), b, i, color, bg, align: '' | left | center | right, valign: '' | top | middle | bottom }
import { h } from './ui.js';
import { uid } from './format.js';
import { isChoice } from './fields.js';
import { pdfSize } from './media.js';
import { migrateForm, sectionList, isReport } from './sections.js';

export const FINE = 4; // un element se poate așeza pe sfert de celulă (fără „aliniere la grilă”)
export const REF_W = 360;
export const emptyStyle = () => ({ size: '', b: false, i: false, color: '', bg: '', align: '', valign: '' });

export function newForm(name, t, layout = 1) {
  return { id: uid(), name, kind: 'screen', cols: 12, rowH: 24, snap: true, items: generate(t, layout, 12), known: t.fields.map(f => f.id) };
}

export function newItem(kind, o = {}) {
  return { id: uid(), kind, fid: '', text: '', x: 0, y: 0, w: 12, h: 2, showLabel: true, labelPos: 'top', ls: emptyStyle(), vs: emptyStyle(), border: false, ...o };
}

// Completează un formular citit (ex. din fișier) cu proprietățile lipsă. Machetele vechi trec pe secțiuni (sections.js);
// `items` = elementele Detaliului (același tablou), pentru editorul și tipărirea de acum.
const normItem = it => ({ ...newItem(it.kind || 'field'), ...it, ls: { ...emptyStyle(), ...(it.ls || {}) }, vs: { ...emptyStyle(), ...(it.vs || {}) } });
export function normForm(fm) {
  const m = migrateForm({ cols: 12, rowH: 24, snap: true, known: [], kind: 'screen', ...fm });
  for (const x of sectionList(m)) x.s.items = x.s.items.map(normItem);
  m.items = m.sections.detail.items;
  return m;
}

// Înălțimea potrivită a unui câmp, în rânduri de 24 px.
export function fieldH(f) {
  if (['textarea'].includes(f.type)) return 5;
  if (['photo', 'signature', 'subtable'].includes(f.type)) return 7;
  if (isChoice(f) && ['radio', 'checkbox', 'chips'].includes(f.choice.style)) return 4;
  if (f.type === 'bool') return 2;
  return 3;
}
const WIDE = f => ['textarea', 'photo', 'signature', 'subtable', 'gps'].includes(f.type) || (isChoice(f) && ['radio', 'checkbox', 'chips'].includes(f.choice.style));

// Șabloanele de machetă (Formular nou, Generează): [valoare, nume]
export const LAYOUTS = [[1, 'Câmpurile pe o coloană'], [2, 'Câmpurile pe două coloane'], ['left', 'Etichete în stânga'], ['photo', 'Fișă cu poza sus']];

// Macheta automată: o coloană sau două (câmpurile lungi / mari pe toată lățimea). y de la `startY`.
// 'left': o coloană, cu numele câmpului în stânga valorii; 'photo': prima imagine sus, centrată, apoi două coloane.
// hOf: înălțimea unui câmp în rânduri (ecran: fieldH; tipărire: printH).
export function generate(t, layout = 1, cols = 12, fields = t.fields, startY = 0, hOf = fieldH) {
  if (layout === 'left') {
    return generate(t, 1, cols, fields, startY, hOf).map(it => ({ ...it, labelPos: WIDE(t.fields.find(f => f.id === it.fid) || {}) ? 'top' : 'left', h: hOf === fieldH ? Math.max(2, it.h - 1) : it.h }));
  }
  if (layout === 'photo') {
    const ph = fields.find(f => f.type === 'photo');
    if (!ph) return generate(t, 2, cols, fields, startY, hOf);
    const w = Math.round(cols * 2 / 3), ph0 = hOf === fieldH ? 9 : hOf(ph) + 4;
    const top = newItem('field', { fid: ph.id, x: Math.floor((cols - w) / 2), y: startY, w, h: ph0, showLabel: false });
    return [top, ...generate(t, 2, cols, fields.filter(f => f !== ph), startY + ph0, hOf)];
  }
  const items = [];
  let y = startY, x = 0, rowH = 0;
  const half = Math.floor(cols / 2);
  const flush = () => { if (x) { y += rowH; x = 0; rowH = 0; } };
  for (const f of fields) {
    const hh = hOf(f);
    if (layout === 2 && !WIDE(f)) {
      items.push(newItem('field', { fid: f.id, x: x ? half : 0, y, w: x ? cols - half : half, h: hh }));
      rowH = Math.max(rowH, hh);
      if (x) flush(); else x = half;
    } else {
      flush();
      items.push(newItem('field', { fid: f.id, x: 0, y, w: cols, h: hh }));
      y += hh;
    }
  }
  flush();
  return items;
}

// Elementele de afișat: cele ale formularului (cu câmpuri existente) + câmpurile noi ale tabelului, la final.
export function effectiveItems(fm, t) {
  const ids = new Set(t.fields.map(f => f.id));
  const items = fm.items.filter(it => it.kind !== 'field' || ids.has(it.fid));
  const placed = new Set(items.map(it => it.fid));
  const known = new Set(fm.known || []);
  const fresh = t.fields.filter(f => !placed.has(f.id) && !known.has(f.id));
  if (fresh.length) items.push(...generate(t, 1, fm.cols, fresh, bottom(items), isReport(fm) ? printHOf : fieldH));
  return items;
}
// înălțimile pe hârtie (aceleași ca printH din sheetpdf.js; aici fără import, ca să nu se încarce modulul PDF)
// imaginea: înălțimea din setările PDF ale câmpului (rânduri de 6 mm, plus numele)
export const printHOf = f => (f.type === 'textarea' ? 4 : f.type === 'photo' ? Math.min(30, Math.ceil(pdfSize(f).h / 6) + 1) : f.type === 'signature' ? 5 : f.type === 'subtable' ? 6 : 2);
export const bottom = items => items.reduce((m, it) => Math.max(m, it.y + it.h), 0);

// Stilul unui element ca variabile CSS (folosite de .fcell în formular și de editor).
// scale: pixeli pe unitatea mărimii (ecran: 1 px; editor: zoom; tipărire: pixeli pe punct tipografic).
export function styleCell(cell, it, scale = 1) {
  const set = (k, v) => { if (v !== '' && v != null && v !== false) cell.style.setProperty(k, v); };
  const st = (p, s) => {
    if (+s.size > 0) set(`--${p}-size`, (s.size * scale).toFixed(1) + 'px');
    if (s.b) set(`--${p}-w`, '700');
    if (s.i) set(`--${p}-i`, 'italic');
    if (s.color) { set(`--${p}-color`, s.color); cell.classList.add(p + 'col'); }
    if (s.bg) { set(`--${p}-bg`, s.bg); cell.classList.add(p + 'bg'); }
    if (s.align) set(`--${p}-align`, s.align);
  };
  st('ls', it.ls || {});
  st('vs', it.vs || {});
  const va = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[it.vs?.valign];
  if (va) set('--valign', va);
  if (it.border) cell.classList.add('bord');
  if (it.kind === 'field' && it.showLabel === false) cell.classList.add('nolabel');
  if (it.kind === 'field' && it.labelPos === 'left') cell.classList.add('lleft');
}

// Formularul așezat pe grilă: rows = Map(idCâmp -> elementul câmpului din formular).
// Rândurile grilei cresc dacă un câmp are nevoie de mai mult loc (nimic nu se taie).
export function layoutForm(fm, t, rows) {
  const items = effectiveItems(fm, t).slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const grid = h('div', { class: 'fgrid', style: `--cols: ${fm.cols * FINE}; --rowh: ${fm.rowH / FINE}px` });
  for (const it of items) {
    let el;
    if (it.kind === 'field') { el = rows.get(it.fid); if (!el) continue; }
    else if (it.kind === 'text') el = h('div', { class: 'ftext' }, it.text || '');
    else if (it.kind === 'line') el = h('hr', { class: 'fline' });
    else continue; // controalele noi (calculate, imagine, subformular…) se afișează din R5
    const cell = h('div', { class: 'fcell k-' + it.kind }, el);
    const q = v => Math.max(0, Math.round(v * FINE));
    cell.style.gridColumn = `${q(it.x) + 1} / span ${Math.max(1, q(it.w))}`;
    cell.style.gridRow = `${q(it.y) + 1} / span ${Math.max(1, q(it.h))}`;
    styleCell(cell, it);
    grid.append(cell);
  }
  return grid;
}

// Formularul folosit la completare: alegerea din „Deschide cu…” (reținută pe telefon), altfel cel implicit.
const choiceKey = tid => 'colectii.form.' + tid;
export function chosenForm(t) {
  let id;
  try { id = localStorage.getItem(choiceKey(t.id)); } catch { id = null; }
  if (id == null) id = t.defForm || '';
  const fm = id ? (t.forms || []).find(x => x.id === id && !isReport(x)) : null;
  return fm ? normForm(fm) : null;
}
export function chooseForm(tid, id) {
  try { if (id == null) localStorage.removeItem(choiceKey(tid)); else localStorage.setItem(choiceKey(tid), id); } catch { /* nu contează */ }
}
export const screenForms = t => (t.forms || []).filter(x => !isReport(x));
