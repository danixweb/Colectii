// Așezarea valorilor în cardurile listei și a totalurilor de la final.
// Fiecare câmp poate avea un rând (1, 2, 3…) și o poziție pe rând: stânga, centru, dreapta.
// Pe un rând, valorile prezente împart lățimea în mod egal (dacă lipsește o poziție, celelalte primesc locul ei).
// Câmpurile fără rând stabilit se așază ca înainte: fiecare pe rândul lui, după cele poziționate.
import { h, icon } from './ui.js';
import { show, getVal, isEmpty, can, mapsUrl, choiceColor, inkOn, isChoice } from './fields.js';
import { recordColors } from './rules.js';

const MEDIA = ['photo', 'signature', 'password'];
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
// extra: valorile asociate (câmpuri virtuale); cele cu rând ales intră în grila cardului, celelalte rămân sub câmpul lor
export function cardLayout(t, extra = []) {
  // câmpul grupat apare în subtitlul grupului, nu și în carduri
  const vis = t.fields.filter(f => f.showInList && !MEDIA.includes(f.type) && !f.group);
  let fs = vis.length || t.fields.some(f => f.showInList && !f.group) ? vis : t.fields.filter(f => !MEDIA.includes(f.type) && !f.group).slice(0, 3);
  fs = fs.concat(extra.filter(isPlaced));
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

// Valoare asociată cu poziție proprie în card (rând ales în design)
export const isPlaced = vf => !!vf?.rel && rowOf(vf.listRow) > 0;

// Bifă pentru Da/Nu afișat „ca casetă de bifare”.
export const checkMark = on => h('span', { class: 'chk' + (on ? ' on' : ''), role: 'img', 'aria-label': on ? 'Da' : 'Nu' }, on ? icon('check') : null);
export const isCheckbox = f => f.type === 'bool' && f.boolStyle === 'checkbox';
export const isListEditable = f => !!f.listEdit && can.listEdit(f.type) && !f.readOnly;

// opts.onEdit(f): dacă e dat, valorile câmpurilor „editabile în listă” pot fi atinse
// opts.rel: Map(idCâmp -> câmpuri virtuale) cu valorile asociate afișate sub valoarea câmpului „din alt tabel”
export function renderCardRows(t, rec, layout, { sample = false, onEdit = null, rel = null } = {}) {
  return layout.map((row, i) => {
    const cells = row.map(it => {
      const f = it.f;
      const v = sample ? null : getVal(t, rec, f);
      const edit = !sample && onEdit && isListEditable(f);
      // Da/Nu ca bifă: „Nu” e o bifă goală, deci nu e valoare lipsă
      const box = isCheckbox(f);
      const empty = !sample && !box && isEmpty(v);
      // câmpul cu „Se aplică înregistrării” colorează tot cardul, nu doar celula lui
      const colors = sample || f.rulesRow ? null : recordColors(t, rec, f);
      if (empty && !edit && !colors && row.length === 1 && i > 0) return null; // rând gol: nu ocupă loc
      let content;
      if (sample) content = f.name;
      else if (box) content = checkMark(v === true);
      else if (empty) content = edit || colors ? h('span', { class: colors ? '' : 'muted' }, '—') : i === 0 ? h('span', { class: 'muted' }, '(gol)') : '';
      else if (f.type === 'gps' && onEdit && !edit) content = h('a', { class: 'maplink', href: mapsUrl(v), target: '_blank', rel: 'noopener', title: 'Deschide în Google Maps', onclick: e => e.stopPropagation() }, icon('pin'), show(f, v));
      // Alegere cu mai multe valori „vertical”: una sub alta
      else if (Array.isArray(v) && f.choice?.on && f.choice.orient === 'v') content = h('span', { class: 'vlist' }, show(f, v));
      else content = valuePills(f, v) || show(f, v);
      return h('div', {
        class: `lc al-${it.align}` + (edit ? ' editable' : '') + (colors ? ' hl' : '') + (f.rel ? ' relcell' : ''),
        style: colors ? `--hl-bg: ${colors.bg}; --hl-fg: ${colors.fg}` : null,
        role: edit ? 'button' : null, tabindex: edit ? '0' : null,
        'aria-label': edit ? `Editează ${f.name}` : null,
        onclick: edit ? e => { e.stopPropagation(); onEdit(f); } : null,
        onkeydown: edit ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onEdit(f); } } : null,
      },
      it.label && !sample && (!empty || edit) ? h('span', { class: 'k' }, (f.rel ? f.shortName : f.name) + ': ') : null,
      content,
      relLine(t, rec, rel?.get(f.id)?.filter(vf => !isPlaced(vf)), sample));
    });
    if (cells.every(c => !c)) return null;
    return h('div', { class: 'lrow' + (i === 0 ? ' ttl' : ' line'), style: `grid-template-columns: repeat(${row.length}, minmax(0, 1fr))` }, cells);
  });
}

// Valorile unui câmp de alegere ca etichete colorate (doar dacă cel puțin o valoare are culoare); altfel null.
export function valuePills(f, v) {
  if (!isChoice(f) || !Object.keys(f.choice.colorOf || {}).length || isEmpty(v)) return null;
  const base = { ...f, list: { ...f.list, on: false } };
  const items = (Array.isArray(v) ? v : [v]).map(x => [show(base, x), choiceColor(f, show(base, x))]);
  if (!items.some(([, c]) => c)) return null;
  return h('span', { class: 'pills' + (f.choice.orient === 'v' ? ' v' : '') }, items.map(([l, c]) => pill(l, c)));
}
export const pill = (label, c) => h('span', { class: 'pill' + (c ? '' : ' plain'), style: c ? `--pc: ${c}; --pi: ${inkOn(c)}` : null }, label);

// Totaluri: se așază în ordinea câmpurilor, fiecare în poziția aleasă (stânga / centru / dreapta).
// Un total trece pe rând nou dacă are „Rând nou” sau dacă poziția lui nu mai e liberă pe rândul curent
// (ocupată, ori aflată înaintea unei poziții deja folosite: „stânga” după „dreapta”).
export function totalRows(tot) {
  const rows = [];
  let cur = null, last = -1;
  for (const x of tot) {
    const align = ALIGN_ORDER[x.field.totAlign] != null ? x.field.totAlign : 'left';
    const pos = ALIGN_ORDER[align];
    if (!cur || x.field.totNewRow || pos <= last) { cur = []; rows.push(cur); }
    cur.push({ x, align });
    last = pos;
  }
  return rows;
}

// Câmpul și agregările lui formează un singur bloc, pus întreg în poziția aleasă.
export function renderTotals(tot) {
  return totalRows(tot).map(row => h('div', { class: 'trow grid', style: `grid-template-columns: repeat(${row.length}, minmax(0, 1fr))` },
    row.map(({ x, align }) => h('div', { class: `tcell al-${align}` },
      h('span', { class: 'tname' }, x.field.name + ':'), ' ',
      x.items.map(([k, v], i) => [i ? h('span', { class: 'tsep' }, ' · ') : null, h('span', { class: 'tv' }, h('small', {}, k), h('b', {}, v))])))));
}

// Rândul mic cu valorile asociate ale unui câmp „din alt tabel” (ex. „Telefon: 0722… · Oraș: Cluj”).
function relLine(t, rec, list, sample) {
  if (!list?.length) return null;
  const parts = sample
    ? list.map(vf => vf.shortName)
    : list.map(vf => { const v = getVal(t, rec, vf); return isEmpty(v) ? null : `${vf.shortName}: ${isCheckbox(vf) ? (v === true ? '☑' : '☐') : show(vf, v)}`; }).filter(Boolean);
  return parts.length ? h('div', { class: 'relv' }, parts.join(' · ')) : null;
}
