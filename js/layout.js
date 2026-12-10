// Așezarea valorilor în cardurile listei și a totalurilor de la final.
// Fiecare câmp poate avea un rând (1, 2, 3…) și o poziție pe rând: stânga, centru, dreapta.
// Pe un rând, valorile prezente împart lățimea în mod egal (dacă lipsește o poziție, celelalte primesc locul ei).
// Câmpurile fără rând stabilit se așază ca înainte: fiecare pe rândul lui, după cele poziționate.
import { h } from './ui.js';
import { show, getVal, isEmpty } from './fields.js';

const MEDIA = ['photo', 'signature'];
const ALIGN_ORDER = { left: 0, center: 1, right: 2 };
export const ALIGNS = [['left', 'Stânga'], ['center', 'Centru'], ['right', 'Dreapta']];
export const MAX_ROWS = 6;

const rowOf = v => (+v >= 1 ? Math.floor(+v) : 0);

// Grupează elementele pe rânduri. items: [{ f, row, align, ... }] -> [[item, ...], ...]
function group(items) {
  const fixed = new Map(), auto = [];
  for (const it of items) {
    if (it.row) (fixed.get(it.row) || fixed.set(it.row, []).get(it.row)).push(it);
    else auto.push([it]);
  }
  const rows = [...fixed.entries()].sort((a, b) => a[0] - b[0])
    .map(([, list]) => list.sort((a, b) => ALIGN_ORDER[a.align] - ALIGN_ORDER[b.align] || a.k - b.k));
  return rows.concat(auto);
}

// Rândurile cardului unui tabel: [[{ f, align, label, title }]]
export function cardLayout(t) {
  const vis = t.fields.filter(f => f.showInList && !MEDIA.includes(f.type));
  const fs = vis.length || t.fields.some(f => f.showInList) ? vis : t.fields.filter(f => !MEDIA.includes(f.type)).slice(0, 3);
  const anyFixed = fs.some(f => rowOf(f.listRow));
  const items = fs.map((f, k) => ({
    f, k, row: rowOf(f.listRow), align: ALIGN_ORDER[f.listAlign] != null ? f.listAlign : 'left',
    // fără poziții stabilite: primul câmp e titlul (fără etichetă), restul „Nume: valoare”
    label: rowOf(f.listRow) ? !!f.listLabel : !(k === 0 && !anyFixed),
  }));
  const rows = group(items);
  if (rows[0]) rows[0].forEach(it => { it.title = true; });
  return rows;
}

export function renderCardRows(t, rec, layout, { sample = false } = {}) {
  return layout.map((row, i) => {
    const cells = row.map(it => {
      const v = sample ? null : getVal(t, rec, it.f);
      const txt = sample ? it.f.name : show(it.f, v);
      const empty = !sample && isEmpty(v);
      if (empty && row.length === 1 && i > 0) return null; // rând gol: nu ocupă loc
      return h('div', { class: `lc al-${it.align}` },
        it.label && !sample && !empty ? h('span', { class: 'k' }, it.f.name + ': ') : null,
        empty ? (i === 0 ? h('span', { class: 'muted' }, '(gol)') : '') : txt);
    });
    if (cells.every(c => !c)) return null;
    return h('div', { class: 'lrow' + (i === 0 ? ' ttl' : ' line'), style: `grid-template-columns: repeat(${row.length}, minmax(0, 1fr))` }, cells);
  });
}

// Totaluri: tot = computeTotals(...) -> elemente pentru subsolul listei
export function renderTotals(tot) {
  const anyFixed = tot.some(x => rowOf(x.field.totRow));
  const items = tot.map((x, k) => ({ x, k, row: rowOf(x.field.totRow), align: ALIGN_ORDER[x.field.totAlign] != null ? x.field.totAlign : 'left' }));
  return group(items).map(row => {
    // un singur total pe rând, fără poziție: aspectul clasic (nume în stânga, valori în dreapta)
    if (row.length === 1 && (!row[0].row || !anyFixed) && row[0].align === 'left') {
      const { x } = row[0];
      return h('div', { class: 'trow' },
        h('span', { class: 'tname' }, x.field.name),
        h('span', { class: 'tvals' }, x.items.map(([k, v]) => h('span', { class: 'tv' }, h('small', {}, k), h('b', {}, v)))));
    }
    return h('div', { class: 'trow grid', style: `grid-template-columns: repeat(${row.length}, minmax(0, 1fr))` },
      row.map(({ x, align }) => h('div', { class: `tcell al-${align}` },
        h('div', { class: 'tname' }, x.field.name),
        h('div', { class: 'tvals' }, x.items.map(([k, v]) => h('span', { class: 'tv' }, h('small', {}, k), h('b', {}, v)))))));
  });
}
