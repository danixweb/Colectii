// Editorul de formular (macheta pentru ecran) și lista formularelor unui tabel (în Design).
import * as db from './db.js';
import { h, icon, toast, confirmBox, promptBox, sheet, modal, fieldRow, switchEl } from './ui.js';
import { go, goBack } from './nav.js';
import { loadTable, cache } from './state.js';
import { TYPES, show, getVal } from './fields.js';
import { uid, uniqueName } from './format.js';
import { notFound } from './design.js';
import { LAYOUTS, newForm, newItem, normForm, generate, effectiveItems, bottom, styleCell, emptyStyle, chooseForm, screenForms, REF_W, fieldH } from './formview.js';

// ================= Lista formularelor (grupă în ecranul Design) =================
export function formsSection(t, redraw) {
  const forms = screenForms(t);
  const save = async () => { await db.saveTabel(t); redraw(); };
  const setDefault = async id => { t.defForm = id; chooseForm(t.id, null); await save(); toast(id ? 'Formular implicit schimbat' : 'Se folosește formularul automat'); };
  const item = (fm, def) => h('div', { class: 'card fitem' },
    h('span', { class: 'fic' }, icon('form')),
    h('div', { class: 'grow tap', onclick: () => (fm ? go(`#/t/${t.id}/form/${fm.id}`) : null) },
      h('div', { class: 'ttl' }, fm ? fm.name : 'Automat', def ? h('span', { class: 'badge' }, 'implicit') : null),
      h('div', { class: 'sub' }, fm ? `${fm.items.length} elemente · grilă ${fm.cols} coloane` : 'Câmpurile unul sub altul, în ordinea din design')),
    h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Meniu formular',
      onclick: () => sheet(fm ? fm.name : 'Automat', fm ? [
        { label: 'Editează macheta', icon: 'edit', run: () => go(`#/t/${t.id}/form/${fm.id}`) },
        !def ? { label: 'Folosește-l implicit', icon: 'check', run: () => setDefault(fm.id) } : null,
        { label: 'Redenumește', icon: 'pen', run: async () => { const n = await promptBox('Redenumește formularul', fm.name); if (n) { fm.name = n; await save(); } } },
        { label: 'Duplică', icon: 'copy', run: async () => { const c = { ...structuredClone(fm), id: uid(), name: uniqueName(fm.name + ' (copie)', forms.map(x => x.name)) }; t.forms.push(c); await save(); } },
        {
          label: 'Șterge', icon: 'trash', danger: true, run: async () => {
            if (!(await confirmBox(`Ștergi formularul „${fm.name}”? Datele nu se pierd.`, 'Șterge', true))) return;
            t.forms = t.forms.filter(x => x.id !== fm.id);
            if (t.defForm === fm.id) t.defForm = '';
            await save();
          },
        },
      ] : [!def ? { label: 'Folosește-l implicit', icon: 'check', run: () => setDefault('') } : null]),
    }, icon('more')));
  const add = async () => {
    const it = await sheet('Formular nou', LAYOUTS.map(([v, l]) => ({ label: l, icon: v === 2 ? 'grid' : 'form', value: v })));
    if (!it) return;
    const name = await promptBox('Numele formularului', uniqueName('Formular', forms.map(x => x.name)), { okLabel: 'Creează' });
    if (!name) return;
    const fm = newForm(name, t, it.value);
    t.forms = [...(t.forms || []), fm];
    await db.saveTabel(t);
    go(`#/t/${t.id}/form/${fm.id}`);
  };
  return h('div', { class: 'forms' },
    h('h3', { class: 'pad-x formsh' }, 'Formulare'),
    h('p', { class: 'muted small pad-x' }, 'Datele se completează în formularul implicit; din listă se poate alege altul („Deschide cu…”).'),
    item(null, !t.defForm || !forms.some(x => x.id === t.defForm)),
    forms.map(fm => item(fm, t.defForm === fm.id)),
    h('div', { class: 'pad-x' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: add }, icon('plus'), 'Formular nou')));
}

// ================= Editorul machetei =================
const STEPS = [8, 12, 16, 20, 24, 32, 40];
const SIZES = ['', '10', '12', '14', '16', '18', '20', '24', '28', '32'];

export async function screenFormEdit(ctx, el, tid, formId) {
  const t = await loadTable(tid);
  if (!t) return notFound(ctx, el);
  const orig = (t.forms || []).find(x => x.id === formId);
  if (!orig) return notFound(ctx, el);
  const fm = normForm(structuredClone(orig));
  fm.items = effectiveItems(fm, t); // câmpurile adăugate între timp apar la final
  const start = JSON.stringify(fm);
  let done = false;
  let selId = null;
  let zoom = 1;
  const undo = [], redo = [];
  const snap0 = () => JSON.stringify({ items: fm.items, cols: fm.cols, rowH: fm.rowH, snap: fm.snap });
  let last = snap0();
  const changed = () => { const s = snap0(); if (s !== last) { undo.push(last); redo.length = 0; last = s; } draw(); };
  const restore = s => { Object.assign(fm, JSON.parse(s)); last = s; if (!fm.items.some(i => i.id === selId)) selId = null; draw(); };

  ctx.setTitle('Formular · ' + fm.name);
  ctx.back = `#/t/${tid}/design`;
  ctx.canLeave = async () => done || JSON.stringify(fm) === start
    || confirmBox('Ai modificări nesalvate la formular. Ieși fără să le salvezi?', 'Ieși fără salvare', true);
  const actions = () => ctx.setActions([
    { icon: 'undo', label: 'Anulează', run: () => { if (undo.length) { redo.push(last); restore(undo.pop()); } } },
    { icon: 'redo', label: 'Refă', run: () => { if (redo.length) { undo.push(last); restore(redo.pop()); } } },
    { icon: 'check', label: 'Salvează', run: save },
  ]);
  actions();

  const sample = cache.records.reduce((m, r) => (!m || (r.seq || 0) > (m.seq || 0) ? r : m), null);
  const fieldOf = id => t.fields.find(f => f.id === id);
  const step = () => (fm.snap ? 1 : 0.25);
  const snapV = v => Math.round(v / step()) * step();

  const tools = h('div', { class: 'fe-tools' });
  const wrap = h('div', { class: 'fe-wrap' });
  const props = h('div', { class: 'fe-props' });
  el.append(tools, wrap, props, h('div', { class: 'savebar' },
    h('button', { type: 'button', class: 'btn primary block', onclick: save }, icon('check'), 'Salvează formularul')));

  function tbtn(ic, label, run, on = false) {
    return h('button', { type: 'button', class: 'btn ghost sm' + (on ? ' on' : ''), 'aria-label': label, title: label, onclick: run }, icon(ic), h('span', { class: 'fe-tl' }, label));
  }
  function drawTools() {
    tools.replaceChildren(
      tbtn('plus', 'Adaugă', addItem),
      tbtn('grid', 'Grilă', gridDialog),
      tbtn('form', 'Generează', regenerate),
      tbtn('minus', 'Micșorează', () => { zoom = Math.max(0.6, +(zoom - 0.2).toFixed(1)); draw(); }),
      tbtn('plus', 'Mărește', () => { zoom = Math.min(2, +(zoom + 0.2).toFixed(1)); draw(); }));
  }

  // ---- suprafața: grila și elementele (mutare = tragere, colțul din dreapta-jos = redimensionare)
  function draw() {
    const W = REF_W * zoom, cw = W / fm.cols, rh = fm.rowH * zoom;
    const rows = Math.max(bottom(fm.items) + 6, 20);
    const surf = h('div', {
      class: 'fe-surf',
      style: `width:${W}px;height:${rows * rh}px;background-size:${cw}px ${rh}px`,
      onpointerdown: e => { if (e.target === surf) { selId = null; draw(); } },
    });
    for (const it of fm.items) {
      const f = it.kind === 'field' ? fieldOf(it.fid) : null;
      const box = h('div', {
        class: 'fe-item k-' + it.kind + (it.id === selId ? ' sel' : ''),
        style: `left:${it.x * cw}px;top:${it.y * rh}px;width:${it.w * cw}px;height:${it.h * rh}px;font-size:${14 * zoom}px`,
      });
      const lab = h('div', { class: 'fe-lab' }, f ? f.name : '');
      const val = h('div', { class: 'fe-val' });
      if (it.kind === 'field') {
        const v = sample && f ? show(f, getVal(t, sample, f)) : '';
        val.textContent = v || (f ? TYPES[f.type]?.label : '');
        if (f?.type === 'subtable') val.textContent = 'Subtabel: ' + f.name;
        if (it.showLabel !== false) box.append(lab);
        box.append(val);
      } else if (it.kind === 'text') { val.textContent = it.text || 'Text'; box.append(val); }
      else box.append(h('div', { class: 'fe-hr' }));
      styleCell(box, it);
      const handle = h('div', { class: 'fe-h', 'aria-label': 'Redimensionează' });
      box.append(handle);
      drag(box, it, false, cw, rh);
      drag(handle, it, true, cw, rh);
      surf.append(box);
    }
    wrap.replaceChildren(surf);
    drawProps();
  }

  function drag(node, it, resize, cw, rh) {
    node.addEventListener('pointerdown', e => {
      e.stopPropagation();
      e.preventDefault();
      if (selId !== it.id) { selId = it.id; drawProps(); wrap.querySelectorAll('.fe-item').forEach(b => b.classList.remove('sel')); (resize ? node.parentNode : node).classList.add('sel'); }
      const sx = e.clientX, sy = e.clientY, o = { x: it.x, y: it.y, w: it.w, h: it.h };
      const box = resize ? node.parentNode : node;
      const mv = ev => {
        const dx = (ev.clientX - sx) / cw, dy = (ev.clientY - sy) / rh;
        if (resize) {
          it.w = Math.min(fm.cols - it.x, Math.max(step(), snapV(o.w + dx)));
          it.h = Math.max(step(), snapV(o.h + dy));
        } else {
          it.x = Math.min(fm.cols - it.w, Math.max(0, snapV(o.x + dx)));
          it.y = Math.max(0, snapV(o.y + dy));
        }
        box.style.left = it.x * cw + 'px'; box.style.top = it.y * rh + 'px';
        box.style.width = it.w * cw + 'px'; box.style.height = it.h * rh + 'px';
      };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); changed(); };
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', up);
    });
  }

  // ---- proprietățile elementului ales
  function styleBox(title, s, withV) {
    const color = (key, label) => h('div', { class: 'fe-color' }, h('span', { class: 'small muted' }, label),
      h('input', { type: 'color', class: 'colorpick', value: s[key] || '#888888', oninput: e => { s[key] = e.target.value; }, onchange: changed }),
      s[key] ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Fără culoare', onclick: () => { s[key] = ''; changed(); } }, icon('x')) : null);
    const seg = (key, opts) => h('div', { class: 'seg', role: 'group' }, opts.map(([k, l]) => h('button', {
      type: 'button', class: (s[key] || '') === k ? 'on' : '', onclick: () => { s[key] = k; changed(); },
    }, l)));
    return h('div', { class: 'fe-style' },
      h('div', { class: 'flabel' }, title),
      h('div', { class: 'fe-row' },
        h('select', { 'aria-label': 'Mărimea textului', onchange: e => { s.size = e.target.value; changed(); } }, SIZES.map(z => h('option', { value: z, selected: String(s.size) === z }, z ? z + ' px' : 'Mărime implicită'))),
        h('button', { type: 'button', class: 'btn sm' + (s.b ? ' on' : ''), 'aria-pressed': String(!!s.b), onclick: () => { s.b = !s.b; changed(); } }, h('b', {}, 'B')),
        h('button', { type: 'button', class: 'btn sm' + (s.i ? ' on' : ''), 'aria-pressed': String(!!s.i), onclick: () => { s.i = !s.i; changed(); } }, h('i', {}, 'I'))),
      h('div', { class: 'fe-row' }, color('color', 'Text'), color('bg', 'Fond')),
      seg('align', [['', 'Implicit'], ['left', 'Stânga'], ['center', 'Centru'], ['right', 'Dreapta']]),
      withV ? seg('valign', [['', 'Sus (impl.)'], ['middle', 'Mijloc'], ['bottom', 'Jos']]) : null);
  }
  function drawProps() {
    const it = fm.items.find(i => i.id === selId);
    if (!it) {
      props.replaceChildren(h('p', { class: 'muted small' }, 'Atinge un element ca să-l alegi; trage-l ca să-l muți, iar colțul din dreapta-jos îl redimensionează. Rândurile cresc singure în formular dacă un câmp are nevoie de mai mult loc.'));
      return;
    }
    const f = it.kind === 'field' ? fieldOf(it.fid) : null;
    const num = (key, label) => fieldRow(label, h('input', {
      type: 'number', step: step(), min: 0, value: it[key],
      onchange: e => { const v = Math.max(key === 'w' || key === 'h' ? step() : 0, snapV(parseFloat(e.target.value) || 0)); it[key] = key === 'x' ? Math.min(v, fm.cols - it.w) : key === 'w' ? Math.min(v, fm.cols - it.x) : v; changed(); },
    }));
    props.replaceChildren(...[
      h('div', { class: 'fe-ph' }, h('b', {}, f ? f.name : it.kind === 'text' ? 'Text fix' : 'Linie'),
        h('button', { type: 'button', class: 'btn danger ghost sm', onclick: () => { fm.items = fm.items.filter(i => i !== it); selId = null; changed(); } }, icon('trash'), 'Scoate')),
      h('div', { class: 'two four' }, num('x', 'Coloana'), num('y', 'Rândul'), num('w', 'Lățime'), num('h', 'Înălțime')),
      it.kind === 'text' ? fieldRow('Textul', h('textarea', { rows: 2, value: it.text, oninput: e => { it.text = e.target.value; }, onchange: changed })) : null,
      it.kind === 'field' ? h('label', { class: 'checkrow' }, switchEl(it.showLabel !== false, v => { it.showLabel = v; changed(); }), h('span', {}, 'Arată numele câmpului')) : null,
      it.kind === 'field' && it.showLabel !== false ? fieldRow('Poziția numelui', h('div', { class: 'seg' }, [['top', 'Deasupra'], ['left', 'În stânga']].map(([k, l]) => h('button', {
        type: 'button', class: (it.labelPos || 'top') === k ? 'on' : '', onclick: () => { it.labelPos = k; changed(); },
      }, l)))) : null,
      it.kind === 'field' && it.showLabel !== false ? styleBox('Stilul numelui', it.ls, false) : null,
      it.kind !== 'line' ? styleBox(it.kind === 'text' ? 'Stilul textului' : 'Stilul valorii', it.vs, true) : null,
      h('label', { class: 'checkrow' }, switchEl(!!it.border, v => { it.border = v; changed(); }), h('span', {}, 'Chenar')),
      it.kind !== 'line' ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => copyStyle(it) }, icon('copy'), 'Copiază stilul la…') : null,
    ].filter(Boolean));
  }
  async function copyStyle(src) {
    const others = fm.items.filter(i => i !== src && i.kind === src.kind);
    if (!others.length) return toast('Nu există alte elemente de același fel');
    const it = await sheet('Copiază stilul la', [
      { label: `Toate (${others.length})`, icon: 'check', value: others },
      ...others.map(o => ({ label: o.kind === 'field' ? fieldOf(o.fid)?.name || '?' : o.text || 'Text', value: [o] })),
    ]);
    if (!it) return;
    for (const o of it.value) { o.ls = structuredClone(src.ls); o.vs = structuredClone(src.vs); o.border = src.border; o.labelPos = src.labelPos; o.showLabel = src.showLabel; }
    changed();
    toast('Stil copiat');
  }

  async function addItem() {
    const placed = new Set(fm.items.map(i => i.fid));
    const free = t.fields.filter(f => !placed.has(f.id));
    const it = await sheet('Adaugă în formular', [
      ...free.map(f => ({ label: f.name, icon: 'design', value: f })),
      { label: 'Text fix (titlu, notă)', icon: 'text', value: 'text' },
      { label: 'Linie de separare', icon: 'minus', value: 'line' },
    ]);
    if (!it) return;
    const y = bottom(fm.items);
    const n = it.value === 'text' ? newItem('text', { text: 'Titlu', y, h: 2, vs: { ...emptyStyle(), size: '18', b: true } })
      : it.value === 'line' ? newItem('line', { y, h: 1 })
      : newItem('field', { fid: it.value.id, y, h: fieldH(it.value) });
    n.w = fm.cols;
    fm.items.push(n);
    selId = n.id;
    changed();
    wrap.scrollTop = wrap.scrollHeight;
  }

  async function regenerate() {
    const it = await sheet('Generează automat', LAYOUTS.map(([v, l]) => ({ label: l, icon: v === 2 ? 'grid' : 'form', value: v })));
    if (!it) return;
    if (fm.items.length && !(await confirmBox('Macheta actuală se înlocuiește (poți reveni cu Anulează). Continui?', 'Generează'))) return;
    fm.items = generate(t, it.value, fm.cols);
    selId = null;
    changed();
  }

  async function gridDialog() {
    let cols = fm.cols, rowH = fm.rowH, snap = fm.snap;
    const ok = await modal({
      title: 'Grila',
      body: h('div', { class: 'stack' },
        fieldRow('Coloane', h('select', { onchange: e => { cols = +e.target.value; } }, [4, 6, 8, 12, 16, 24].map(c => h('option', { value: c, selected: c === cols }, String(c))))),
        fieldRow('Înălțimea unui rând', h('select', { onchange: e => { rowH = +e.target.value; } }, STEPS.map(c => h('option', { value: c, selected: c === rowH }, c + ' px')))),
        h('label', { class: 'checkrow' }, switchEl(snap, v => { snap = v; }), h('span', {}, 'Aliniere la grilă (altfel pe sfert de celulă)')),
        h('p', { class: 'muted small' }, 'La schimbarea numărului de coloane, elementele își păstrează proporțiile.')),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Aplică', value: true, cls: 'primary' }],
    });
    if (!ok) return;
    if (cols !== fm.cols) {
      const k = cols / fm.cols, q = v => Math.round(v * k * 4) / 4;
      for (const it of fm.items) { it.x = q(it.x); it.w = Math.max(0.25, Math.min(cols - it.x, q(it.w))); }
    }
    if (rowH !== fm.rowH) { const k = fm.rowH / rowH, q = v => Math.round(v * k * 4) / 4; for (const it of fm.items) { it.y = q(it.y); it.h = Math.max(0.25, q(it.h)); } }
    Object.assign(fm, { cols, rowH, snap });
    if (snap) for (const it of fm.items) { for (const k of ['x', 'y']) it[k] = Math.round(it[k]); for (const k of ['w', 'h']) it[k] = Math.max(1, Math.round(it[k])); it.w = Math.min(it.w, cols - it.x); }
    changed();
  }

  async function save() {
    fm.known = t.fields.map(f => f.id);
    const i = t.forms.findIndex(x => x.id === fm.id);
    if (i < 0) return toast('Formularul a fost șters între timp', 'err');
    t.forms[i] = fm;
    await db.saveTabel(t);
    done = true;
    toast('Formular salvat');
    goBack(`#/t/${tid}/design`);
  }

  drawTools();
  draw();
}
