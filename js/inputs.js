// Controale de introducere pentru fiecare tip de câmp.
// buildInput(f, value, opts) -> { el, get(): {value}|{error}, set(v) }
// opts: { readOnly, onChange, suggestions: [..], onListAdd(field, rawText) }
import { h, icon, modal, toast, switchEl, viewImage, promptBox, choose } from './ui.js';
import { parseValue, show, isEmpty, can, mapsUrl, isChoice, isMulti, choiceGroups, choiceColor, inkOn } from './fields.js';
import { valuePills } from './layout.js';
import { norm } from './format.js';
import { imageRefs, makeImage, addPending, dropPending, isPending, urlOf } from './media.js';
import { isEncrypted, ensureUnlocked, decryptValue } from './crypto.js';
import { openCalc } from './calc.js';

let dlCounter = 0;

export function buildInput(f, value, o = {}) {
  // câmp Alegere afișat cu toate valorile (radio, bife) sau ca etichete
  if (isChoice(f) && ['radio', 'checkbox', 'chips'].includes(f.choice.style)) return choiceInput(f, value, o);
  // mai multe valori din alt tabel: fereastra de alegere cu bife
  if (isMulti(f) && f.lookup?.on) return listInput(f, value, o);
  if (f.list?.on && can.list(f.type)) return listInput(f, value, o);
  switch (f.type) {
    case 'textarea': return textareaInput(f, value, o);
    case 'date': case 'time': case 'datetime': return dateInput(f, value, o);
    case 'bool': return boolInput(f, value, o);
    case 'photo': return photoInput(f, value, o);
    case 'password': return passwordInput(f, value, o);
    case 'signature': return signatureInput(f, value, o);
    case 'gps': return gpsInput(f, value, o);
    case 'autonumber': return staticInput(f, value, '(automat)');
    case 'formula': return staticInput(f, value, '—');
    default: return textInput(f, value, o);
  }
}

const numStr = v => (typeof v === 'number' ? String(v).replace('.', ',') : v ?? '');

function textInput(f, value, o) {
  const TYPE = { email: 'email', phone: 'tel', url: 'url' };
  const MODE = { int: 'numeric', decimal: 'decimal', currency: 'decimal' };
  const inp = h('input', {
    type: TYPE[f.type] || 'text', inputmode: MODE[f.type] || null,
    readonly: o.readOnly || null, autocomplete: 'off', enterkeyhint: 'next',
    value: numStr(value),
  });
  if (f.type === 'int') inp.setAttribute('inputmode', 'decimal'); // permite semnul minus pe iOS
  const wrap = h('div', { class: 'ctl' });
  if (f.prefix && ['int', 'decimal'].includes(f.type)) wrap.append(h('span', { class: 'affix' }, f.prefix));
  wrap.append(inp);
  if (f.suffix && ['int', 'decimal'].includes(f.type)) wrap.append(h('span', { class: 'affix' }, f.suffix));
  if (f.type === 'currency') wrap.append(h('span', { class: 'affix' }, f.currency || 'lei'));
  if (o.lookup && !o.readOnly) {
    attachLookup(wrap, inp, o.lookup, () => o.onChange?.());
  } else if (o.suggestions?.length) {
    const id = 'dl' + (++dlCounter);
    wrap.append(h('datalist', { id }, o.suggestions.map(s => h('option', { value: s }))));
    inp.setAttribute('list', id);
  }
  const action = { email: ['mail', 'mailto:'], phone: ['phone', 'tel:'], url: ['link', ''] }[f.type];
  if (action) {
    wrap.append(h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Deschide',
      onclick: () => {
        const v = inp.value.trim();
        if (!v) return;
        let href = action[1] + v;
        if (f.type === 'url' && !/^[a-z]+:/i.test(v)) href = 'https://' + v;
        if (f.type === 'phone') href = 'tel:' + v.replace(/[^\d+]/g, '');
        window.open(href, '_blank');
      },
    }, icon(action[0])));
  }
  // C9: calculatorul pornește de la valoarea din căsuță; „Pune în câmp” o înlocuiește cu rezultatul rotunjit
  if (f.calc && can.calc(f.type) && !o.readOnly) {
    wrap.append(h('button', {
      type: 'button', class: 'icon-btn calc-btn', 'aria-label': 'Calculator', title: 'Calculator',
      onclick: async () => {
        const cur = parseValue(f, inp.value);
        const r = await openCalc(f, cur.error ? null : cur.value);
        if (!r) return;
        inp.value = numStr(r.value);
        o.onChange?.();
      },
    }, icon('calc')));
  }
  if (f.type === 'barcode' && !o.readOnly) {
    wrap.append(h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Scanează',
      onclick: async () => { const code = await scanBarcode(); if (code) { inp.value = code; o.onChange?.(); } },
    }, icon('scan')));
  }
  inp.addEventListener('input', () => o.onChange?.());
  return { el: wrap, input: inp, get: () => parseValue(f, inp.value), set: v => { inp.value = numStr(v); } };
}

// ---- Valori din alt tabel: listă sub căsuță (după MIN caractere) și, opțional, săgeată de combobox.
// lk: { values: [text], combo: bool, source: 'Tabel › Câmp' }
const LOOKUP_MIN = 2;
const LOOKUP_MAX = 80;

function attachLookup(wrap, inp, lk, changed) {
  const box = h('div', { class: 'ac', role: 'listbox', hidden: true });
  const holder = h('div', { class: 'ac-holder' });
  let items = [], active = -1;

  const close = () => { box.hidden = true; active = -1; inp.setAttribute('aria-expanded', 'false'); };
  const pick = v => { inp.value = v; close(); changed(); };
  const mark = (txt, q) => {
    if (!q) return txt;
    const k = norm(txt).indexOf(q);
    // norm() păstrează lungimea literelor, deci pozițiile coincid cu textul original
    return k < 0 ? txt : [txt.slice(0, k), h('b', {}, txt.slice(k, k + q.length)), txt.slice(k + q.length)];
  };
  function open(all) {
    const raw = inp.value.trim();
    const q = norm(raw);
    if (!all && q.length < LOOKUP_MIN) return close();
    let found = q && !all ? lk.values.filter(v => norm(v).includes(q)) : lk.values.slice();
    if (q && !all) {
      const starts = found.filter(v => norm(v).startsWith(q));
      found = starts.concat(found.filter(v => !norm(v).startsWith(q)));
    }
    const more = found.length - LOOKUP_MAX;
    items = found.slice(0, LOOKUP_MAX);
    active = -1;
    box.replaceChildren(...[
      ...items.map((v, i) => h('div', {
        class: 'ac-item' + (norm(v) === q ? ' on' : ''), role: 'option',
        onpointerdown: e => e.preventDefault(), // păstrează focusul în căsuță
        onclick: () => pick(v),
        'data-i': i,
      }, mark(v, all ? '' : q))),
      !items.length && !(lk.add && raw) ? h('div', { class: 'ac-empty' }, lk.values.length ? 'Nicio valoare găsită' : `Tabelul „${lk.source}” nu are valori`) : null,
      // valoare nouă: se adaugă ca înregistrare în tabelul sursă (dacă e permis în design)
      lk.add && raw && !lk.values.some(v => norm(v) === q) ? h('div', {
        class: 'ac-item ac-add', role: 'option', onpointerdown: e => e.preventDefault(),
        onclick: async () => { if (await lk.add(raw)) pick(raw); },
      }, icon('plus'), ` Adaugă „${raw}” în ${lk.source.split(' › ').slice(0, -1).join(' › ') || 'tabelul sursă'}`) : null,
      more > 0 ? h('div', { class: 'ac-empty' }, `încă ${more} valori – scrie mai mult pentru a restrânge`) : null,
    ].filter(Boolean));
    box.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
  const setActive = k => {
    const els = box.querySelectorAll('.ac-item');
    if (!els.length) return;
    active = (k + els.length) % els.length;
    els.forEach((e, i) => e.classList.toggle('act', i === active));
    els[active].scrollIntoView({ block: 'nearest' });
  };

  inp.setAttribute('aria-autocomplete', 'list');
  inp.setAttribute('aria-expanded', 'false');
  inp.addEventListener('input', () => open(false));
  inp.addEventListener('focus', () => { if (inp.value.trim().length >= LOOKUP_MIN) open(false); });
  inp.addEventListener('blur', () => setTimeout(close, 150));
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (box.hidden) open(true); else setActive(active + 1); }
    else if (e.key === 'ArrowUp' && !box.hidden) { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter' && !box.hidden && active >= 0) { e.preventDefault(); pick(items[active]); }
    else if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); close(); }
  });
  if (lk.combo) {
    wrap.append(h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Arată toate valorile',
      onpointerdown: e => e.preventDefault(),
      onclick: () => { if (box.hidden) { inp.focus(); open(true); } else close(); },
    }, icon('down')));
  }
  // lista se așază sub rândul căsuței
  wrap.classList.add('has-ac');
  holder.append(box);
  wrap.append(holder);
}

function textareaInput(f, value, o) {
  const ta = h('textarea', { rows: 3, readonly: o.readOnly || null, value: value ?? '' });
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 400) + 'px'; };
  ta.addEventListener('input', () => { fit(); o.onChange?.(); });
  requestAnimationFrame(fit);
  return { el: h('div', { class: 'ctl' }, ta), get: () => parseValue(f, ta.value), set: v => { ta.value = v ?? ''; fit(); } };
}

function dateInput(f, value, o) {
  const type = { date: 'date', time: 'time', datetime: 'datetime-local' }[f.type];
  // step=1 păstrează secundele (ex. valori importate din CSV)
  const inp = h('input', { type, step: f.type === 'date' ? null : '1', readonly: o.readOnly || null, value: value ?? '' });
  inp.addEventListener('input', () => o.onChange?.());
  inp.addEventListener('change', () => o.onChange?.());
  return { el: h('div', { class: 'ctl' }, inp), get: () => parseValue(f, inp.value), set: v => { inp.value = v ?? ''; } };
}

function boolInput(f, value, o) {
  if (f.boolStyle === 'checkbox') {
    const cb = h('input', { type: 'checkbox', class: 'cbox', checked: !!value, disabled: !!o.readOnly });
    const lab = h('span', { class: 'muted' }, value ? 'Da' : 'Nu');
    cb.addEventListener('change', () => { lab.textContent = cb.checked ? 'Da' : 'Nu'; o.onChange?.(); });
    return {
      el: h('label', { class: 'ctl boolctl' }, cb, lab),
      get: () => ({ value: cb.checked }),
      set: v => { cb.checked = !!v; lab.textContent = v ? 'Da' : 'Nu'; },
    };
  }
  const sw = switchEl(!!value, () => o.onChange?.());
  if (o.readOnly) sw.input.disabled = true;
  const lab = h('span', { class: 'muted' }, value ? 'Da' : 'Nu');
  sw.input.addEventListener('change', () => { lab.textContent = sw.input.checked ? 'Da' : 'Nu'; });
  return {
    el: h('label', { class: 'ctl boolctl' }, sw, lab),
    get: () => ({ value: sw.input.checked }),
    set: v => { sw.input.checked = !!v; lab.textContent = v ? 'Da' : 'Nu'; },
  };
}

function staticInput(f, value, placeholder) {
  const span = h('div', { class: 'static' });
  const set = v => { span.textContent = isEmpty(v) ? placeholder : show(f, v); };
  set(value);
  return { el: h('div', { class: 'ctl' }, span), get: () => ({ value }), set };
}

// Culoarea valorii (dacă are): bulină în liste, fundal pe opțiunea aleasă.
const dot = (f, label) => { const c = choiceColor(f, label); return c ? h('span', { class: 'vdot', style: `--pc: ${c}` }) : null; };
const chipStyle = (f, label) => { const c = choiceColor(f, label); return c ? `--pc: ${c}; --pi: ${inkOn(c)}` : null; };

// ---- Alege din listă
function listInput(f, value, o) {
  const multi = isMulti(f) || (!!f.list.multi && !!f.list.on);
  let val = multi
    ? (Array.isArray(value) ? value.slice() : isEmpty(value) ? [] : [value])
    : (Array.isArray(value) ? value[0] ?? null : value ?? null);
  const btn = h('button', { type: 'button', class: 'picker' + (f.choice?.orient === 'v' ? ' vlist' : ''), disabled: !!o.readOnly });
  const draw = () => {
    const txt = isEmpty(val) ? '' : show(f, val);
    btn.replaceChildren(...[h('span', { class: 'grow' + (txt ? '' : ' muted') }, (txt && valuePills(f, val)) || txt || 'Alege…'), o.readOnly ? null : icon('down')].filter(Boolean));
  };
  btn.addEventListener('click', async () => {
    const r = await pickFromList(f, val, multi, o);
    if (r === undefined) return;
    val = r;
    draw();
    o.onChange?.();
  });
  draw();
  return {
    el: h('div', { class: 'ctl' }, btn),
    get: () => ({ value: multi ? (val.length ? val : null) : val }),
    set: v => { val = multi ? (Array.isArray(v) ? v : isEmpty(v) ? [] : [v]) : v; draw(); },
  };
}

function pickFromList(f, current, multi, o) {
  const base = { ...f, list: { ...f.list, on: false } };
  const opts = [];
  const seen = new Set();
  const addOpt = v => { const k = norm(show(base, v)); if (v != null && !seen.has(k)) { seen.add(k); opts.push(v); } };
  // valorile: lista proprie sau, pentru sursa „alt tabel”, valorile tabelului (o.lookup.values)
  const fromTable = !!f.lookup?.on;
  (fromTable ? (o.lookup?.values || []) : (f.list.values || [])).forEach(s => addOpt(parseValue(base, s).value));
  const canAdd = fromTable ? !!o.lookup?.add : !!f.list.allowNew;
  (multi ? current : [current]).forEach(v => { if (!isEmpty(v)) addOpt(v); });
  const sel = new Set(multi ? current : []);
  const same = (a, b) => norm(show(base, a)) === norm(show(base, b));

  return modal({
    title: f.name, cls: 'sheet picker-modal',
    body: close => {
      const q = h('input', { type: 'search', placeholder: canAdd ? 'Caută sau scrie o valoare nouă…' : 'Caută…', enterkeyhint: 'done' });
      const ul = h('div', { class: 'opts' });
      const draw = () => {
        const s = norm(q.value.trim());
        ul.replaceChildren();
        const shown = opts.filter(v => !s || norm(show(base, v)).includes(s));
        // subtitluri de categorie (doar fără căutare)
        const groups = s ? [{ cat: '', items: shown }] : choiceGroups(f, shown, v => show(base, v));
        for (const { cat, items } of groups) {
          if (cat) ul.append(h('div', { class: 'opt-cat' }, cat));
          for (const v of items) {
          const on = multi ? [...sel].some(x => same(x, v)) : !isEmpty(current) && same(current, v);
          ul.append(h('button', {
            type: 'button', class: 'opt' + (on ? ' on' : ''),
            onclick: () => {
              if (!multi) return close(v);
              const ex = [...sel].find(x => same(x, v));
              if (ex !== undefined) sel.delete(ex); else sel.add(v);
              draw();
            },
          }, multi ? h('span', { class: 'chk' + (on ? ' on' : '') }, on ? icon('check') : null) : null, dot(f, show(base, v)), h('span', { class: 'grow' }, show(base, v)), !multi && on ? icon('check') : null));
          }
        }
        const raw = q.value.trim();
        if (raw && canAdd && !opts.some(v => norm(show(base, v)) === norm(raw))) {
          ul.append(h('button', {
            type: 'button', class: 'opt add',
            onclick: async () => {
              const p = parseValue(base, raw);
              if (p.error) return toast(p.error, 'err');
              if (fromTable) { if (!(await o.lookup.add(raw))) return; } else await o.onListAdd?.(f, raw, await askCat(f));
              addOpt(p.value);
              if (!multi) return close(p.value);
              sel.add(p.value);
              q.value = '';
              draw();
            },
          }, icon('plus'), h('span', { class: 'grow' }, `Adaugă „${raw}”`)));
        }
        if (!ul.children.length) ul.append(h('p', { class: 'muted pad' }, opts.length ? 'Nicio valoare găsită.' : 'Lista este goală.'));
      };
      q.addEventListener('input', draw);
      q.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const first = ul.querySelector('.opt');
        first?.click();
      });
      draw();
      if (!opts.length) setTimeout(() => q.focus(), 60);
      return h('div', { class: 'stack' }, opts.length > 6 || canAdd ? q : null, ul);
    },
    buttons: multi
      ? [{ label: 'Golește', value: () => [], cls: 'ghost' }, { label: 'OK', value: () => opts.filter(v => [...sel].some(x => same(x, v))), cls: 'primary' }]
      : [{ label: 'Golește', value: null, cls: 'ghost' }],
  });
}

// Categoria unei valori noi (doar dacă lista are categorii).
async function askCat(f) {
  const cats = f.choice?.cats || [];
  if (!cats.length) return '';
  const c = await choose('În ce categorie?', [{ label: '(fără categorie)', value: '' }, ...cats.map(x => ({ label: x, value: x }))]);
  return c || '';
}

// ---- Alegere afișată în formular: butoane radio (o valoare), casete de bifare sau etichete (mai multe valori)
// Valorile vin din lista proprie sau, pentru sursa „alt tabel”, din o.lookup.values.
function choiceInput(f, value, o) {
  const style = f.choice.style;
  const multi = style !== 'radio' && isMulti(f);
  const base = { ...f, list: { ...f.list, on: false } };
  const label = v => show(base, v);
  const same = (a, b) => norm(label(a)) === norm(label(b));
  let val = multi ? (Array.isArray(value) ? value.slice() : isEmpty(value) ? [] : [value]) : (Array.isArray(value) ? value[0] ?? null : value ?? null);
  const opts = [];
  const addOpt = v => { if (v != null && v !== '' && !opts.some(x => same(x, v))) opts.push(v); };
  const src = f.lookup?.on ? (o.lookup?.values || []) : (f.list.values || []);
  src.forEach(x => addOpt(parseValue(base, x).value));
  (multi ? val : [val]).forEach(v => { if (!isEmpty(v)) addOpt(v); });
  const isOn = v => (multi ? val.some(x => same(x, v)) : !isEmpty(val) && same(val, v));
  // valoare nouă: în lista proprie sau, dacă e permis, ca înregistrare nouă în tabelul sursă
  const allowNew = !o.readOnly && (f.lookup?.on ? !!o.lookup?.add : !!f.list.allowNew);
  const wrap = h('div', { class: 'ctl choice' });
  const changed = () => { draw(); o.onChange?.(); };

  const toggle = v => {
    if (o.readOnly) return;
    if (multi) val = isOn(v) ? val.filter(x => !same(x, v)) : opts.filter(x => isOn(x) || same(x, v));
    else val = isOn(v) ? null : v; // atingerea valorii alese o șterge
    changed();
  };
  const addNew = async () => {
    const raw = (await promptBox('Valoare nouă', '', { placeholder: f.name, okLabel: 'Adaugă' }))?.trim();
    if (!raw) return;
    const p = parseValue(base, raw);
    if (p.error) return toast(p.error, 'err');
    const known = opts.find(x => same(x, p.value));
    if (!known) {
      if (f.lookup?.on) { if (!(await o.lookup.add(raw))) return; } else await o.onListAdd?.(f, raw, await askCat(f));
      addOpt(p.value);
    }
    const v = known ?? p.value;
    if (multi) { if (!isOn(v)) val = opts.filter(x => isOn(x) || same(x, v)); } else val = v;
    changed();
  };
  const plus = () => h('button', { type: 'button', class: 'btn ghost sm ch-add', onclick: addNew, 'aria-label': 'Adaugă o valoare nouă' }, icon('plus'), 'Nouă');

  function draw() {
    const box = h('div', { class: 'choices ' + (f.choice.orient === 'v' ? 'v' : 'h') });
    if (style === 'chips') {
      // etichete: doar valorile alese, cu × ; + deschide lista cu toate valorile
      for (const v of opts.filter(isOn)) {
        box.append(h('span', { class: 'chip on', style: chipStyle(f, label(v)) }, label(v),
          o.readOnly ? null : h('button', { type: 'button', class: 'chip-x', 'aria-label': `Scoate ${label(v)}`, onclick: () => toggle(v) }, icon('x'))));
      }
      if (!o.readOnly) {
        box.append(h('button', {
          type: 'button', class: 'btn ghost sm ch-add', 'aria-label': 'Alege valori',
          onclick: async () => {
            const r = await pickFromList(f, val, true, { ...o, onListAdd: async (ff, raw, cat) => { addOpt(parseValue(base, raw).value); await o.onListAdd?.(ff, raw, cat); } });
            if (r === undefined) return;
            val = r;
            changed();
          },
        }, icon('plus'), 'Alege'));
      } else if (!val.length) box.append(h('span', { class: 'muted' }, '—'));
    } else {
      for (const { cat, items } of choiceGroups(f, opts, label)) {
        if (cat) box.append(h('div', { class: 'ch-cat' }, cat));
        for (const v of items) {
          const on = isOn(v);
          box.append(h('button', {
            type: 'button', class: 'ch-opt' + (on ? ' on' : '') + (choiceColor(f, label(v)) ? ' clr' : ''), role: multi ? 'checkbox' : 'radio', 'aria-checked': String(on),
            style: chipStyle(f, label(v)), disabled: !!o.readOnly, onclick: () => toggle(v),
          }, multi ? h('span', { class: 'chk' + (on ? ' on' : '') }, on ? icon('check') : null) : h('span', { class: 'rad' + (on ? ' on' : '') }), h('span', {}, label(v))));
        }
      }
      if (!opts.length) box.append(h('span', { class: 'muted' }, f.lookup?.on ? 'Tabelul sursă nu are valori.' : 'Lista este goală.'));
      if (allowNew) box.append(plus());
    }
    wrap.replaceChildren(box);
  }
  draw();
  return {
    el: wrap,
    get: () => ({ value: multi ? (val.length ? val : null) : val }),
    set: v => { val = multi ? (Array.isArray(v) ? v.slice() : isEmpty(v) ? [] : [v]) : (Array.isArray(v) ? v[0] ?? null : v ?? null); (multi ? val : [val]).forEach(x => { if (!isEmpty(x)) addOpt(x); }); draw(); },
  };
}

// ---- Imagine
export async function compressImage(file, max = 1280, q = 0.75) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * sc);
    c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}

// Câmpul Imagine: oricâte imagini (sau până la limita din design), miniaturi în grilă.
// Valoarea = lista id-urilor (vezi media.js); imaginile noi se salvează odată cu înregistrarea.
function photoInput(f, value, o) {
  let refs = imageRefs(value);
  const max = +f.images?.max > 0 ? +f.images.max : Infinity;
  const wrap = h('div', { class: 'ctl media' });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' });
  const changed = () => { draw(); o.onChange?.(); };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= refs.length) return; [refs[i], refs[j]] = [refs[j], refs[i]]; changed(); };
  const remove = i => { const [r] = refs.splice(i, 1); if (isPending(r)) dropPending(r); changed(); };
  function draw() {
    const grid = h('div', { class: 'imgs' });
    refs.forEach((r, i) => {
      const img = h('img', { class: 'thumb', alt: `Imaginea ${i + 1}`, onclick: () => viewImages(refs, i) });
      urlOf(r).then(u => { if (u) img.src = u; else img.classList.add('missing'); });
      grid.append(h('div', { class: 'imgcell' }, img,
        o.readOnly ? null : h('div', { class: 'imgbar' },
          i > 0 ? h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Mută înainte', onclick: () => move(i, -1) }, '‹') : null,
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Șterge imaginea ${i + 1}`, onclick: () => remove(i) }, icon('trash')))));
    });
    const kids = [file];
    if (refs.length) kids.push(grid);
    if (!o.readOnly && refs.length < max) {
      kids.push(h('button', { type: 'button', class: 'btn sm', onclick: () => file.click() }, icon('camera'), refs.length ? 'Adaugă imagini' : 'Foto / galerie'));
    } else if (!refs.length) kids.push(h('span', { class: 'muted' }, '—'));
    if (refs.length > 1) kids.push(h('span', { class: 'muted small' }, `${refs.length} imagini`));
    wrap.replaceChildren(...kids);
  }
  file.addEventListener('change', async () => {
    const list = [...file.files];
    file.value = '';
    if (!list.length) return;
    const room = max - refs.length;
    if (list.length > room) toast(`Se pot adăuga cel mult ${max} imagini; s-au luat primele ${room}`);
    for (const fl of list.slice(0, room)) {
      try { refs.push(addPending(await makeImage(fl))); }
      catch { toast('O imagine nu a putut fi încărcată', 'err'); }
    }
    changed();
  });
  draw();
  return { el: wrap, get: () => ({ value: refs.length ? refs.slice() : null }), set: v => { refs = imageRefs(v); draw(); } };
}

// Vizualizare pe tot ecranul, cu trecere între imagini (butoane și glisare).
export function viewImages(refs, start = 0) {
  if (!refs.length) return;
  let i = start;
  const img = h('img', { alt: '' });
  const count = h('div', { class: 'iv-count' });
  const show1 = async () => { count.textContent = refs.length > 1 ? `${i + 1} / ${refs.length}` : ''; img.src = (await urlOf(refs[i], true)) || ''; };
  const go = d => { i = (i + d + refs.length) % refs.length; show1(); };
  let x0 = null;
  img.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  img.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); });
  show1();
  return modal({
    cls: 'image-view',
    body: close => h('div', { class: 'iv' }, img, count,
      refs.length > 1 ? h('button', { type: 'button', class: 'iv-nav prev', 'aria-label': 'Imaginea precedentă', onclick: () => go(-1) }, '‹') : null,
      refs.length > 1 ? h('button', { type: 'button', class: 'iv-nav next', 'aria-label': 'Imaginea următoare', onclick: () => go(1) }, '›') : null,
      h('button', { type: 'button', class: 'iv-close', 'aria-label': 'Închide', onclick: () => close() }, icon('x'))),
  });
}

// ---- Parolă: valoarea salvată e criptată; se arată doar după deblocarea colecției (o.cid).
// Textul scris acum se întoarce ca { plain } și se criptează la salvarea înregistrării (crypto.encryptPending).
function passwordInput(f, value, o) {
  let enc = isEncrypted(value) ? value : null;
  let plain = null, dirty = false, shown = false;
  const inp = h('input', {
    type: 'password', autocomplete: 'new-password', spellcheck: false, readOnly: !!o.readOnly,
    placeholder: enc ? '•••••  (atinge ochiul pentru a o vedea)' : '',
    oninput: () => { plain = inp.value; dirty = true; o.onChange?.(); },
  });
  const reveal = async () => {
    if (enc && plain == null) {
      if (!(await ensureUnlocked(o.cid))) return false;
      try { plain = await decryptValue(o.cid, enc); } catch { toast('Parola nu poate fi citită', 'err'); return false; }
      inp.value = plain;
    }
    return true;
  };
  const eye = h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': 'Arată / ascunde parola',
    onclick: async () => { if (!(await reveal())) return; shown = !shown; inp.type = shown ? 'text' : 'password'; eye.classList.toggle('on', shown); },
  }, icon('eye'));
  const copy = h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': 'Copiază parola',
    onclick: async () => {
      if (!(await reveal())) return;
      if (!inp.value) return toast('Parola este goală');
      try { await navigator.clipboard.writeText(inp.value); toast('Parola a fost copiată'); } catch { toast('Copierea nu este permisă', 'err'); }
    },
  }, icon('copy'));
  const gen = h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': 'Generează o parolă',
    onclick: () => {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
      const a = crypto.getRandomValues(new Uint32Array(16));
      inp.value = plain = [...a].map(x => chars[x % chars.length]).join('');
      dirty = true; shown = true; inp.type = 'text'; eye.classList.add('on');
      o.onChange?.();
    },
  }, icon('refresh'));
  const wrap = h('div', { class: 'ctl pw' }, inp, eye, copy, o.readOnly ? null : gen);
  return {
    el: wrap,
    get: () => ({ value: !dirty ? enc : plain ? { plain } : null }),
    set: v => { enc = isEncrypted(v) ? v : null; plain = null; dirty = false; shown = false; inp.type = 'password'; inp.value = ''; inp.placeholder = enc ? '•••••  (atinge ochiul pentru a o vedea)' : ''; },
  };
}

// ---- Semnătură
function signatureInput(f, value, o) {
  let val = value || null;
  const wrap = h('div', { class: 'ctl media' });
  const draw = () => {
    wrap.replaceChildren();
    if (val) wrap.append(h('img', { class: 'thumb sig', src: val, alt: 'Semnătură', onclick: () => viewImage(val) }));
    if (!o.readOnly) {
      wrap.append(h('button', {
        type: 'button', class: 'btn sm',
        onclick: async () => { const r = await signaturePad(f.name); if (r !== undefined) { val = r; draw(); o.onChange?.(); } },
      }, icon('pen'), val ? 'Semnează din nou' : 'Semnează'));
      if (val) wrap.append(h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Șterge semnătura', onclick: () => { val = null; draw(); o.onChange?.(); } }, icon('trash')));
    } else if (!val) wrap.append(h('span', { class: 'muted' }, '—'));
  };
  draw();
  return { el: wrap, get: () => ({ value: val }), set: v => { val = v || null; draw(); } };
}

function signaturePad(title) {
  let canvas, ctx2, drawn = false;
  return modal({
    title, cls: 'sigmodal',
    body: () => {
      canvas = h('canvas', { class: 'sigpad' });
      requestAnimationFrame(() => {
        const r = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = r.width * dpr;
        canvas.height = r.height * dpr;
        ctx2 = canvas.getContext('2d');
        ctx2.scale(dpr, dpr);
        ctx2.fillStyle = '#fff';
        ctx2.fillRect(0, 0, r.width, r.height);
        ctx2.lineWidth = 2.4;
        ctx2.lineCap = ctx2.lineJoin = 'round';
        ctx2.strokeStyle = '#111';
      });
      let last = null;
      const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); last = pos(e); });
      canvas.addEventListener('pointermove', e => {
        if (!last || !ctx2) return;
        const p = pos(e);
        ctx2.beginPath(); ctx2.moveTo(...last); ctx2.lineTo(...p); ctx2.stroke();
        last = p; drawn = true;
      });
      const end = () => { last = null; };
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      const clear = () => {
        const r = canvas.getBoundingClientRect();
        ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, r.width, r.height); drawn = false;
      };
      return h('div', { class: 'stack' }, canvas, h('button', { type: 'button', class: 'btn ghost sm', onclick: clear }, icon('undo'), 'Șterge desenul'));
    },
    buttons: [
      { label: 'Renunță', value: undefined, cls: 'ghost' },
      { label: 'OK', value: () => (drawn ? canvas.toDataURL('image/png') : null), cls: 'primary' },
    ],
  });
}

// ---- Locație GPS
export function locate() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Locația nu este disponibilă pe acest dispozitiv'));
    navigator.geolocation.getCurrentPosition(
      p => res(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`),
      e => rej(new Error(e.code === 1 ? 'Accesul la locație a fost refuzat' : 'Locația nu a putut fi determinată')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
  });
}

function gpsInput(f, value, o) {
  const inp = h('input', { type: 'text', readonly: o.readOnly || null, value: value ?? '', placeholder: 'lat, long', inputmode: 'decimal' });
  const wrap = h('div', { class: 'ctl' }, inp);
  const busy = h('span', { class: 'spinner', hidden: true });
  const fetchLoc = async () => {
    busy.hidden = false;
    try { inp.value = await locate(); sync(); o.onChange?.(); }
    catch (e) { toast(e.message, 'err'); }
    finally { busy.hidden = true; }
  };
  if (!o.readOnly) wrap.append(busy, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Preia locația', onclick: fetchLoc }, icon('pin')));
  // linkul Google Maps al locației: se deschide în aplicația Google Maps (sau în browser)
  const map = h('a', { class: 'icon-btn maplink', target: '_blank', rel: 'noopener', 'aria-label': 'Deschide în Google Maps', title: 'Deschide în Google Maps' }, icon('map'));
  const sync = () => { const u = mapsUrl(inp.value); if (u) map.href = u; else map.removeAttribute('href'); map.classList.toggle('off', !u); };
  map.addEventListener('click', e => { if (!map.href) { e.preventDefault(); toast('Completează întâi locația', 'err'); } });
  wrap.append(map);
  sync();
  inp.addEventListener('input', () => { sync(); o.onChange?.(); });
  const set = v => { inp.value = v ?? ''; sync(); };
  return { el: wrap, get: () => parseValue(f, inp.value), set, locate: fetchLoc };
}

// ---- Cod de bare / QR
async function scanBarcode() {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    toast('Scanarea nu e disponibilă în acest browser. Introdu codul manual.', 'err');
    return null;
  }
  let stream = null, timer = null;
  const stop = () => { clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); };
  return modal({
    title: 'Scanează codul', cls: 'scanmodal', onClose: stop,
    body: close => {
      const video = h('video', { playsinline: true, muted: true, autoplay: true, class: 'scanvideo' });
      (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          video.srcObject = stream;
          await video.play();
          const det = new window.BarcodeDetector();
          timer = setInterval(async () => {
            try {
              const codes = await det.detect(video);
              if (codes.length) { navigator.vibrate?.(60); close(codes[0].rawValue); }
            } catch { /* cadru invalid, se reîncearcă */ }
          }, 250);
        } catch {
          toast('Camera nu a putut fi pornită', 'err');
          close(null);
        }
      })();
      return h('div', { class: 'stack' }, video, h('p', { class: 'muted small' }, 'Îndreaptă camera spre cod.'));
    },
    buttons: [{ label: 'Renunță', value: null, cls: 'ghost' }],
  });
}
