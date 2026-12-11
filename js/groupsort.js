// Panoul „Sortare și grupare” al raportului (etapa 3, R7), ca „Group, Sort, and Total” din Access.
//
// Nivelurile de grupare (fm.groups, cel mult MAX_LEVELS) și sortările (fm.sorts, tot cel mult MAX_LEVELS):
//   „Grupare după [Câmp] · de la A la Z · cu antet · cu subsol · mai multe ▾”, „Sortare după [Câmp] · descrescător”.
// Modificările se fac direct pe machetă (editorul are Anulează / Refă), iar editorul se redesenează în spatele panoului.
// Funcțiile pure (newGroup, setHeader, setFooter, addTotal…) sunt folosite și de teste și, mai târziu, de expertul de raport (R8).
import { h, icon, modal, confirmBox, switchEl } from './ui.js';
import { bysFor, BY_LABELS, FN_LABELS, MAX_LEVELS } from './aggregate.js';
import { normSection, SECTION_NAMES } from './sections.js';
import { newItem, emptyStyle } from './formview.js';
import { ftype } from './fields.js';
import { norm } from './format.js';

export const groupable = f => !!f && !['photo', 'signature', 'password', 'subtable', 'gps', 'textarea'].includes(f.type);
const isDate = f => ['date', 'datetime'].includes(ftype(f));
const isNum = f => ['int', 'decimal', 'currency', 'autonumber'].includes(ftype(f));
export const TOTAL_FNS = ['sum', 'avg', 'count', 'min', 'max'];
const FN_EXPR = { sum: 'SUM', avg: 'AVG', count: 'COUNT', min: 'MIN', max: 'MAX' };
export const KEEP = [['none', 'Nu'], ['whole', 'Toată grupa pe o pagină'], ['first', 'Antetul cu primul Detaliu']];

// „de la A la Z” / „de la mic la mare” / „de la vechi la nou”
export function dirLabels(f, by) {
  if (isDate(f) && by !== 'prefix') return ['de la vechi la nou', 'de la nou la vechi'];
  if (isNum(f) || ftype(f) === 'formula') return ['de la mic la mare', 'de la mare la mic'];
  if (ftype(f) === 'bool') return ['Nu, apoi Da', 'Da, apoi Nu'];
  return ['de la A la Z', 'de la Z la A'];
}
const byDefault = f => (isDate(f) ? 'month' : 'value');
const nDefault = by => (by === 'prefix' ? 1 : by === 'interval' ? 10 : 0);

export const newGroup = f => ({ fid: f.id, by: byDefault(f), n: nDefault(byDefault(f)), dir: 1, header: null, footer: null, keepTogether: 'none' });

// Textul unui nivel, ca în Access: „Grupare după Oraș · de la A la Z · cu antet · fără subsol”
export function levelText(t, g, isGroup = true) {
  const f = t.fields.find(x => x.id === g.fid);
  if (!f) return (isGroup ? 'Grupare' : 'Sortare') + ' după un câmp șters';
  const by = isGroup && g.by !== 'value' ? ` (${BY_LABELS[g.by]}${g.by === 'prefix' || g.by === 'interval' ? ' ' + (g.n || nDefault(g.by)) : ''})` : '';
  const parts = [`${isGroup ? 'Grupare' : 'Sortare'} după ${f.name}${by}`, dirLabels(f, g.by)[g.dir === -1 ? 1 : 0]];
  if (isGroup) parts.push(g.header ? 'cu antet' : 'fără antet', g.footer ? 'cu subsol' : 'fără subsol');
  return parts.join(' · ');
}

// ---- Elementele create automat
const titleItem = (fm, f) => newItem('calc', {
  expr: `"${String(f?.name || 'Grupa').replace(/"/g, '""')}: " & [Grupa]`, x: 0, y: 0, w: fm.cols, h: 1, showLabel: false,
  vs: { ...emptyStyle(), b: true, size: '11' },
});
// Primul rând liber (pas de un rând) în care încape un element pe coloanele [x, x + w)
function freeY(items, x, w, hh) {
  for (let y = 0; ; y++) {
    if (!items.some(it => it.x < x + w && x < it.x + it.w && it.y < y + hh && y < it.y + it.h)) return y;
  }
}
// Numele unic al unei casete: nu se repetă cu altă casetă sau cu un câmp (câmpul ar avea întâietate în [Nume])
function uniqueName(fm, t, base) {
  const used = new Set([
    ...Object.values(fm.sections).flatMap(s => s?.items || []),
    ...(fm.groups || []).flatMap(g => [...(g.header?.items || []), ...(g.footer?.items || [])]),
  ].map(i => norm(i.name || '').trim()).concat(t.fields.map(f => norm(f.name).trim())));
  let name = base, k = 2;
  while (used.has(norm(name).trim())) name = `${base} ${k++}`;
  return name;
}

// Pornește / oprește antetul grupei li. La pornire, antetul nou are titlul grupei („Oraș: [Grupa]”).
export function setHeader(fm, t, li, on) {
  const g = fm.groups[li];
  if (!on) { g.header = null; return; }
  if (g.header) { g.header.visible = true; return; }
  g.header = normSection({ items: [titleItem(fm, t.fields.find(f => f.id === g.fid))] });
}
// Pornește / oprește subsolul grupei li. La pornire, subsolul nou are „Total [Grupa]” și numărul înregistrărilor.
export function setFooter(fm, t, li, on) {
  const g = fm.groups[li];
  if (!on) { g.footer = null; return; }
  if (g.footer) { g.footer.visible = true; return; }
  const w = Math.max(2, Math.round(fm.cols / 2));
  g.footer = normSection({ items: [newItem('calc', { expr: '"Total " & [Grupa] & " (" & COUNT(*) & ")"', x: 0, y: 0, w, h: 1, showLabel: false, vs: { ...emptyStyle(), b: true } })] });
}

// Totaluri rapide (R7.3): caseta calculată în subsolul grupei li (aliniată sub câmpul din Detaliu), opțional
// totalul general în Subsol raport și procentul din total. tot = { fn, fid, grand, pct }. Întoarce casetele create.
export function addTotal(fm, t, li, tot) {
  const f = tot.fid ? t.fields.find(x => x.id === tot.fid) : null;
  const fn = TOTAL_FNS.includes(tot.fn) ? tot.fn : 'sum';
  if (fn !== 'count' && !f) return [];
  const expr = fn === 'count' && !f ? 'COUNT(*)' : `${FN_EXPR[fn]}([${f.name}])`;
  const fmt = fn === 'count' ? '' : isDate(f) ? 'dd.mm.yyyy' : fn === 'avg' || ['decimal', 'currency'].includes(ftype(f)) ? '#.##0,00' : '#.##0';
  const det = f && fm.sections.detail.items.find(i => i.kind === 'field' && i.fid === f.id);
  const w = det ? det.w : Math.max(2, Math.round(fm.cols / 4));
  const x = det ? det.x : fm.cols - w;
  const what = fn === 'sum' ? f.name : FN_LABELS[fn] + (f ? ' ' + f.name : ''); // „Total Sumă”, „Total Medie Sumă”, „Total Număr”
  const out = [];
  const place = (sec, it) => { it.y = freeY(sec.items, it.x, it.w, it.h); sec.items.push(it); out.push(it); return it; };
  const vs = b => ({ ...emptyStyle(), align: 'right', b });
  // procentul fără total general nou: se folosește totalul general existent cu aceeași expresie
  let grandName = !tot.grand && tot.pct ? fm.sections.reportFooter.items.find(i => i.kind === 'calc' && i.name && i.expr === expr)?.name || null : null;
  if (tot.grand || (tot.pct && !grandName)) {
    const rf = fm.sections.reportFooter;
    rf.visible = true;
    if (!rf.items.length) place(rf, newItem('text', { text: 'Total general', x: 0, w: Math.max(2, Math.round(fm.cols / 3)), h: 1, showLabel: false, vs: { ...emptyStyle(), b: true } }));
    grandName = uniqueName(fm, t, `Total ${what}`);
    place(rf, newItem('calc', { expr, fmt, name: grandName, x, w, h: 1, showLabel: false, vs: vs(true) }));
  }
  if (li != null && fm.groups[li]) {
    if (!fm.groups[li].footer) setFooter(fm, t, li, true);
    const gf = fm.groups[li].footer;
    gf.visible = true;
    const tot1 = place(gf, newItem('calc', { expr, fmt, name: uniqueName(fm, t, `${what} ${li + 1}`), x, w, h: 1, showLabel: false, vs: vs(true) }));
    if (tot.pct && grandName && (fn === 'sum' || fn === 'count')) {
      const pw = Math.max(2, Math.round(fm.cols / 6));
      const px = x + w + pw <= fm.cols ? x + w : Math.max(0, x - pw);
      const p = newItem('calc', { expr: `${expr} / [${grandName}]`, fmt: '0,0%', name: uniqueName(fm, t, `Procent ${what} ${li + 1}`), x: px, w: pw, h: 1, showLabel: false, vs: vs(false) });
      p.y = tot1.y;
      if (gf.items.some(it => it.x < p.x + p.w && p.x < it.x + it.w && it.y < p.y + p.h && p.y < it.y + it.h)) p.y = freeY(gf.items, p.x, p.w, p.h);
      gf.items.push(p);
      out.push(p);
    }
  }
  return out;
}

// Mută un nivel (grupare sau sortare) cu un loc; antetul / subsolul merg cu grupa.
export function moveLevel(list, i, d) {
  const j = i + d;
  if (j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  return true;
}

const itemsOfGroup = g => (g.header?.items.length || 0) + (g.footer?.items.length || 0);

// ---- Panoul. env = { t, changed() (salvează pasul pentru Anulează și redesenează editorul) }
export async function groupSortPanel(fm, env) {
  const { t } = env;
  fm.groups = fm.groups || [];
  fm.sorts = fm.sorts || [];
  const fields = t.fields.filter(groupable);
  const open = new Set(); // nivelurile cu „mai multe” deschise
  const box = h('div', { class: 'stack gs-panel' });
  const done = () => { env.changed(); draw(); };

  const fieldSel = (cur, onPick, label) => h('select', { 'aria-label': label, onchange: e => onPick(fields.find(f => f.id === e.target.value)) },
    !fields.some(f => f.id === cur) ? h('option', { value: '', selected: true }, 'câmp șters – alege altul') : null,
    fields.map(f => h('option', { value: f.id, selected: f.id === cur }, f.name)));
  const dirSel = (g, f) => h('select', { 'aria-label': 'Ordinea', onchange: e => { g.dir = +e.target.value; done(); } },
    dirLabels(f, g.by).map((l, k) => h('option', { value: k ? -1 : 1, selected: (g.dir === -1) === !!k }, l)));
  const arrows = (list, i, what) => [
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Mută ${what} mai sus`, disabled: i === 0, onclick: () => { if (moveLevel(list, i, -1)) done(); } }, icon('up')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Mută ${what} mai jos`, disabled: i === list.length - 1, onclick: () => { if (moveLevel(list, i, 1)) done(); } }, icon('down')),
  ];
  const sw = (on, label, set) => h('label', { class: 'checkrow' }, switchEl(on, set), h('span', {}, label));

  function groupRow(g, i) {
    const f = t.fields.find(x => x.id === g.fid);
    const bys = f ? bysFor(f) : ['value'];
    const more = open.has(i);
    const head = h('div', { class: 'gs-head' },
      h('span', { class: 'gs-lvl' }, `Grupare ${i + 1}`),
      h('span', { class: 'grow' }),
      ...arrows(fm.groups, i, 'gruparea'),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': 'Șterge gruparea', onclick: async () => {
          const n = itemsOfGroup(g);
          if (n && !(await confirmBox(`Antetul și subsolul grupei au ${n} ${n === 1 ? 'element, care se șterge' : 'elemente, care se șterg'} (poți reveni cu Anulează). Ștergi gruparea?`, 'Șterge', true))) return;
          fm.groups.splice(i, 1); open.clear(); done();
        },
      }, icon('trash')));
    const line = h('div', { class: 'gs-line' },
      fieldSel(g.fid, nf => { g.fid = nf.id; if (!bysFor(nf).includes(g.by)) { g.by = byDefault(nf); g.n = nDefault(g.by); } done(); }, 'Câmpul grupării'),
      bys.length > 1 ? h('select', { 'aria-label': 'Gruparea pe', onchange: e => { g.by = e.target.value; g.n = nDefault(g.by); done(); } },
        bys.map(b => h('option', { value: b, selected: b === g.by }, BY_LABELS[b]))) : null,
      g.by === 'prefix' || g.by === 'interval' ? h('input', {
        type: 'number', min: g.by === 'prefix' ? 1 : 0, step: 'any', value: g.n || nDefault(g.by), 'aria-label': g.by === 'prefix' ? 'Câte caractere' : 'Mărimea intervalului',
        class: 'gs-n', onchange: e => { const v = +e.target.value; g.n = v > 0 ? v : nDefault(g.by); done(); },
      }) : null,
      f ? dirSel(g, f) : null);
    const hf = h('div', { class: 'gs-line' },
      sw(!!g.header, 'cu antet', async v => {
        if (!v && g.header?.items.length && !(await confirmBox(`Antetul grupei are ${g.header.items.length} elemente, care se șterg (poți reveni cu Anulează). Continui?`, 'Scoate antetul', true))) return draw();
        setHeader(fm, t, i, v); done();
      }),
      sw(!!g.footer, 'cu subsol', async v => {
        if (!v && g.footer?.items.length && !(await confirmBox(`Subsolul grupei are ${g.footer.items.length} elemente, care se șterg (poți reveni cu Anulează). Continui?`, 'Scoate subsolul', true))) return draw();
        setFooter(fm, t, i, v); done();
      }),
      h('button', { type: 'button', class: 'btn ghost sm', 'aria-expanded': String(more), onclick: () => { if (more) open.delete(i); else open.add(i); draw(); } }, more ? 'mai puțin' : 'mai multe', icon(more ? 'up' : 'down')));
    return h('div', { class: 'gs-level' }, head, line, hf, more ? moreBox(g, i) : null);
  }

  // „mai multe”: păstrarea împreună și totalurile rapide
  function moreBox(g, i) {
    const tot = { fn: 'sum', fid: (fields.find(isNum) || {}).id || '', grand: true, pct: false };
    const nums = fields.filter(f => isNum(f) || (ftype(f) === 'formula') || isDate(f));
    if (!nums.length) tot.fn = 'count';
    const fidSel = h('select', { 'aria-label': 'Câmpul totalului', onchange: e => { tot.fid = e.target.value; } },
      h('option', { value: '' }, '(înregistrările)'),
      nums.map(f => h('option', { value: f.id, selected: f.id === tot.fid }, f.name)));
    const pctRow = sw(tot.pct, 'și procentul din total', v => { tot.pct = v; });
    return h('div', { class: 'gs-more stack' },
      h('div', { class: 'gs-line' }, h('span', { class: 'small' }, 'Ține împreună pe pagină:'),
        h('select', { 'aria-label': 'Ține împreună', onchange: e => { g.keepTogether = e.target.value; done(); } },
          KEEP.map(([k, l]) => h('option', { value: k, selected: g.keepTogether === k }, l)))),
      h('div', { class: 'flabel' }, 'Total rapid în subsolul grupei'),
      h('div', { class: 'gs-line' },
        h('select', { 'aria-label': 'Funcția totalului', onchange: e => { tot.fn = e.target.value; pctRow.hidden = !['sum', 'count'].includes(tot.fn); } },
          TOTAL_FNS.map(k => h('option', { value: k, selected: k === tot.fn }, FN_LABELS[k]))),
        h('span', { class: 'small' }, 'pe'), fidSel),
      sw(tot.grand, 'și totalul general în Subsol raport', v => { tot.grand = v; }),
      pctRow,
      h('button', {
        type: 'button', class: 'btn sm', onclick: () => {
          if (tot.fn !== 'count' && !tot.fid) { tot.fn = 'count'; }
          const made = addTotal(fm, t, i, tot);
          if (made.length) done();
        },
      }, icon('plus'), 'Adaugă totalul'));
  }

  function sortRow(s, i) {
    const f = t.fields.find(x => x.id === s.fid);
    return h('div', { class: 'gs-level gs-sort' },
      h('div', { class: 'gs-head' },
        h('span', { class: 'gs-lvl' }, `Sortare ${i + 1}`),
        h('span', { class: 'grow' }),
        ...arrows(fm.sorts, i, 'sortarea'),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Șterge sortarea', onclick: () => { fm.sorts.splice(i, 1); done(); } }, icon('trash'))),
      h('div', { class: 'gs-line' },
        fieldSel(s.fid, nf => { s.fid = nf.id; done(); }, 'Câmpul sortării'),
        f ? dirSel(s, f) : null));
  }

  function draw() {
    const gs = fm.groups, ss = fm.sorts;
    box.replaceChildren(
      fm.source?.kind === 'record' ? h('p', { class: 'muted small' }, 'Raportul tipărește o fișă pe înregistrare: gruparea are efect doar cu o sursă cu mai multe înregistrări (Raport › Sursa).') : null,
      !gs.length && !ss.length ? h('p', { class: 'muted small' }, 'Înregistrările apar în ordinea din tabel. Adaugă o grupare (cu antet și subsol pe fiecare grupă) sau o sortare.') : null,
      ...gs.map(groupRow),
      gs.length < MAX_LEVELS && fields.length ? h('button', {
        type: 'button', class: 'btn ghost sm', onclick: () => {
          const used = new Set(gs.map(g => g.fid));
          const g = newGroup(fields.find(f => !used.has(f.id)) || fields[0]);
          gs.push(g);
          setHeader(fm, t, gs.length - 1, true); // ca în Access: grupa nouă are antet
          done();
        },
      }, icon('plus'), 'Adaugă o grupare') : null,
      ...ss.map(sortRow),
      ss.length < MAX_LEVELS && fields.length ? h('button', {
        type: 'button', class: 'btn ghost sm', onclick: () => {
          const used = new Set(ss.map(s => s.fid));
          ss.push({ fid: (fields.find(f => !used.has(f.id)) || fields[0]).id, dir: 1 });
          done();
        },
      }, icon('plus'), 'Adaugă o sortare') : null,
      gs.length || ss.length ? h('p', { class: 'muted small' }, `Grupările ordonează înregistrările întâi; sortările ordonează înregistrările din fiecare grupă. Antetul și subsolul grupei apar în editor ca „${SECTION_NAMES.groupHeader}” și „${SECTION_NAMES.groupFooter}”.`) : null);
  }
  draw();
  await modal({ title: 'Sortare și grupare', body: box, cls: 'gs-modal', buttons: [{ label: 'Gata', value: true, cls: 'primary' }] });
}
