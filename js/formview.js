// Formularele create pentru un tabel (macheta pentru ecran): modelul, generarea automată și așezarea pe grilă.
// Formular: { id, name, kind: 'screen', cols, rowH, snap, items, known }
//   cols = coloanele grilei (lățime de referință 360 px); rowH = înălțimea unui rând al grilei, în px;
//   snap = elementele se așază pe liniile grilei (altfel pe un sfert de celulă);
//   known = câmpurile tabelului la ultima salvare (câmpurile adăugate după aceea apar la finalul machetei).
// Element: { id, kind: 'field' | 'text' | 'line' | 'calc' | 'check' | 'image' | 'rect' | 'pagebreak' | 'subform' | 'chart', fid, text, x, y, w, h (unități de grilă, multipli de 1/4),
//   showLabel, labelPos: 'top' | 'left', ls: stilul numelui, vs: stilul valorii, border, z (adâncimea: mai mare = deasupra) }
// margins (formular: px, implicit 0; raport: mm, implicit 12): un număr pentru toate laturile sau { t, r, b, l }
//   stil: { size (px, '' = implicit), b, i, color, bg, align: '' | left | center | right, valign: '' | top | middle | bottom }
import { h } from './ui.js';
import { uid } from './format.js';
import { isChoice, show, getVal, isEmpty } from './fields.js';
import { pdfSize, imageRefs, urlOf } from './media.js';
import { exprText } from './expr.js';
import { migrateForm, sectionList, isReport } from './sections.js';

export const FINE = 4; // un element se poate așeza pe sfert de celulă (fără „aliniere la grilă”)
export const REF_W = 360;
// Marginile pe laturi: { t, r, b, l } (numărul vechi = aceeași margine pe toate laturile).
export function marginsOf(fm, def = 0) {
  const m = fm?.margins;
  if (m && typeof m === 'object') return Object.fromEntries(['t', 'r', 'b', 'l'].map(k => [k, Math.max(0, +m[k] || 0)]));
  const v = m == null || m === '' ? def : Math.max(0, +m || def);
  return { t: v, r: v, b: v, l: v };
}
// Adâncimea: elementele se desenează în ordinea (z, rând, coloană); zOf = cheia pentru ordinea operațiilor din raport.
export const zOf = it => Math.max(-999, Math.min(999, +it.z || 0)) / 1000;
export const stackOrder = items => items.slice().sort((a, b) => (+a.z || 0) - (+b.z || 0) || a.y - b.y || a.x - b.x);
export const emptyStyle = () => ({ size: '', b: false, i: false, color: '', bg: '', align: '', valign: '' });

// Formularul nou: Detaliul după șablon și, din start, un Antet cu numele tabelului (R5.4). Șablonul „rows”
// (Formular continuu): un rând de casete pe înregistrare, cu numele câmpurilor o singură dată, în Antet.
export function newForm(name, t, layout = 1) {
  const items = generate(t, layout, 12);
  const title = newItem('text', { text: t.name, x: 0, y: 0, w: 12, h: 2, vs: { ...emptyStyle(), size: '18', b: true } });
  const head = [title];
  if (layout === 'rows') {
    for (const it of items) head.push(newItem('text', { text: t.fields.find(f => f.id === it.fid)?.name || '', x: it.x, y: 2, w: it.w, h: 1, vs: { ...emptyStyle(), size: '12', b: true } }));
  }
  return {
    id: uid(), name, kind: 'screen', view: layout === 'rows' ? 'continuous' : 'single', cols: 12, rowH: 24, snap: true, items, known: t.fields.map(f => f.id),
    sections: { header: { visible: true, items: head }, footer: { visible: false, items: [] } },
  };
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
export const LAYOUTS = [[1, 'Câmpurile pe o coloană'], [2, 'Câmpurile pe două coloane'], ['left', 'Etichete în stânga'], ['photo', 'Fișă cu poza sus'], ['rows', 'Formular continuu (rânduri)']];
const ROW_SKIP = ['textarea', 'photo', 'signature', 'subtable', 'password', 'gps'];

// Macheta automată: o coloană sau două (câmpurile lungi / mari pe toată lățimea). y de la `startY`.
// 'left': o coloană, cu numele câmpului în stânga valorii; 'photo': prima imagine sus, centrată, apoi două coloane.
// hOf: înălțimea unui câmp în rânduri (ecran: fieldH; tipărire: printH).
export function generate(t, layout = 1, cols = 12, fields = t.fields, startY = 0, hOf = fieldH) {
  if (layout === 'rows') {
    // un rând: primele (cel mult 4) câmpuri scurte, fără nume (numele sunt în Antet)
    const fs = fields.filter(f => !ROW_SKIP.includes(f.type)).slice(0, 4);
    const w = Math.floor(cols / Math.max(1, fs.length));
    return fs.map((f, i) => newItem('field', { fid: f.id, x: i * w, y: startY, w: i === fs.length - 1 ? cols - i * w : w, h: hOf === fieldH ? 2 : hOf(f), showLabel: false }));
  }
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

// Elementele unei secțiuni așezate pe grilă: cellFor(it) -> conținutul celulei (null = se sare).
// Rândurile grilei cresc dacă un element are nevoie de mai mult loc (nimic nu se taie).
// key: secțiunea ('header' / 'detail' / 'footer'); marginile de sus / jos se pun pe prima / ultima secțiune a formularului,
// cele din stânga / dreapta pe toate (și pe rândurile formularului continuu, fără key).
export function itemsGrid(fm, items, cellFor, key = '') {
  const M = isReport(fm) ? { t: 0, r: 0, b: 0, l: 0 } : marginsOf(fm, 0);
  const on = k => !!(fm.sections?.[k]?.visible && fm.sections[k].items?.length);
  const pt = key === 'header' || (key === 'detail' && !on('header')) ? M.t : 0, pb = key === 'footer' || (key === 'detail' && !on('footer')) ? M.b : 0;
  const pad = pt || M.r || pb || M.l ? `;padding:${pt}px ${M.r}px ${pb}px ${M.l}px` : '';
  const grid = h('div', { class: 'fgrid', style: `--cols: ${fm.cols * FINE}; --rowh: ${fm.rowH / FINE}px` + pad });
  const rank = new Map(stackOrder(items).map((it, i) => [it, i]));
  const deep = items.some(it => +it.z);
  for (const it of items.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (it.hidden || it.kind === 'pagebreak') continue;
    const el = cellFor(it);
    if (!el) continue;
    const cell = h('div', { class: 'fcell k-' + it.kind }, el);
    const q = v => Math.max(0, Math.round(v * FINE));
    cell.style.gridColumn = `${q(it.x) + 1} / span ${Math.max(1, q(it.w))}`;
    cell.style.gridRow = `${q(it.y) + 1} / span ${Math.max(1, q(it.h))}`;
    styleCell(cell, it);
    if (deep) cell.style.zIndex = String(rank.get(it) + 1);
    grid.append(cell);
  }
  return grid;
}

// Controalele fără date de completat: text, linie, imagine fixă, dreptunghi, casetă calculată (valoarea se pune
// cu fillCalcs). null pentru celelalte.
export function staticItem(it) {
  switch (it.kind) {
    case 'text': return h('div', { class: 'ftext' }, it.text || '');
    case 'line': return h('hr', { class: 'fline' });
    case 'image': return it.src ? h('img', { class: 'fimg', src: it.src, alt: '', style: `object-fit:${it.fit === 'cover' ? 'cover' : 'contain'}` }) : null;
    case 'rect': return h('div', { class: 'frect' });
    case 'calc': {
      const el = h('div', { class: 'frow fcalc' }, it.showLabel && it.text ? h('div', { class: 'flabel' }, it.text) : null, h('div', { class: 'static fcv' }));
      el._it = it;
      return el;
    }
    default: return null;
  }
}
// Valorile casetelor calculate din root: ctxFor(el) -> contextul expresiei (expr.js).
export function fillCalcs(root, ctxFor) {
  for (const el of root.querySelectorAll('.fcalc')) {
    const r = exprText('=' + (el._it.expr || ''), ctxFor(el), el._it.fmt);
    el.querySelector('.fcv').textContent = r.text;
    el.classList.toggle('err', !!r.error);
    el.title = r.error || '';
  }
}

// O valoare de câmp doar de citit (formular continuu, subformular): numele și valoarea (cu formatul casetei).
export function fieldDisplay(it, t, r) {
  const f = t.fields.find(x => x.id === it.fid);
  if (!f) return null;
  const v = getVal(t, r, f);
  const val = h('div', { class: 'static fdv' });
  if (f.type === 'photo' || f.type === 'signature') {
    const refs = imageRefs(v);
    if (refs.length) { const img = h('img', { class: 'thumb sm', alt: '', loading: 'lazy' }); val.append(img); urlOf(refs[0]).then(u => { if (u) img.src = u; }); }
  } else if (f.type === 'bool' || it.kind === 'check') val.textContent = (v ? '☑ ' : '☐ ') + (it.kind === 'check' ? f.name : v ? 'Da' : 'Nu');
  else if (!isEmpty(v)) val.textContent = it.fmt ? exprText(`=[${f.name}]`, { t, rec: r }, it.fmt).text : show(f, v);
  return h('div', { class: 'frow ro fdisp' }, it.kind === 'check' ? null : h('div', { class: 'flabel' }, f.name), val);
}

// Detaliul unei înregistrări, doar de citit (rândul unui formular continuu, o înregistrare din subformular).
// ctxFor(el) completează contextul casetelor calculate (implicit: doar înregistrarea).
export function recordGrid(fm, t, r, other = () => null) {
  const g = itemsGrid(fm, effectiveItems(fm, t), it => (it.kind === 'field' || it.kind === 'check' ? fieldDisplay(it, t, r) : staticItem(it) || other(it)));
  fillCalcs(g, () => ({ t, rec: r }));
  return g;
}

// Formularul așezat pe grilă (Detaliul): rows = Map(idCâmp -> elementul câmpului din formular);
// other(it) = conținutul controalelor care nu sunt câmpuri sau statice (subformular, grafic).
export function layoutForm(fm, t, rows, other = () => null) {
  return itemsGrid(fm, effectiveItems(fm, t), it => (it.kind === 'field' || it.kind === 'check' ? rows.get(it.fid) || null : staticItem(it) || other(it)), 'detail');
}
// O secțiune (Antet / Subsol formular) așezată pe grilă, cu fondul ei.
export function sectionEl(fm, key, cellFor, cls = '') {
  const s = fm.sections?.[key];
  if (!s || !s.visible || !s.items.length) return null;
  const el = h('div', { class: `fsec fsec-${key}${s.fixed ? ' fixed' : ''} ${cls}`.trim(), style: s.bg ? `background:${s.bg}` : null }, itemsGrid(fm, s.items, cellFor, key));
  return el;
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
