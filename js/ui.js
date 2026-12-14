// Componente UI comune: creare elemente, iconițe, dialoguri, meniu de jos, mesaje.

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'readOnly', 'hidden', 'multiple', 'indeterminate']);

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

const IC = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  drag: '<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01" stroke-width="3.2"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 10v10"/>',
  design: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  db: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pin: '<path d="M12 21s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  pen: '<path d="M3 19c3 0 4-5 7-5s2 4 5 4 4-3 6-4"/><path d="M14 4l3 3-7 7H7v-3z"/>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 012-2h10"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 16.8h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  link: '<path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  report: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
  chart: '<path d="M3 20h18M6 20v-6M11 20V6M16 20v-9M21 20V3" stroke-linecap="round"/>',
  minus: '<path d="M5 12h14"/>',
  zoomin: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8M10.5 7.5v6M7.5 10.5h6"/>',
  zoomout: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8M7.5 10.5h6"/>',
  multi: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/><path d="M5 7l1.5 1.5L9 5.5M15 17l1.5 1.5 2.5-3"/>',
  paste: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4M9 11h6M9 15h4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.5"/>',
  wand: '<path d="M4 20L15 9M14 4v2M19 9h2M17.5 5.5L19 4M18 13l1.5 1.5M10 5.5L8.5 4"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  save: '<path d="M5 4h11l4 4v12H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  folder: '<path d="M3 6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  cloud: '<path d="M7 18h10a4 4 0 00.6-7.95A6 6 0 006.1 9.1 4.5 4.5 0 007 18z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h.01M16 18h.01"/>',
  backspace: '<path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="M17 9l-6 6M11 9l6 6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  // textul în casetă: aliniere orizontală / verticală
  'al-left': '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  'al-center': '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  'al-right': '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  'va-top': '<path d="M4 4h16M9 8h6M9 11h6"/><path d="M12 14v6" stroke-dasharray="1 2.2"/>',
  'va-middle': '<path d="M12 3v4M12 17v4" stroke-dasharray="1 2.2"/><path d="M9 10.5h6M9 13.5h6M4 12h2M18 12h2"/>',
  'va-bottom': '<path d="M12 4v6" stroke-dasharray="1 2.2"/><path d="M9 13h6M9 16h6M4 20h16"/>',
  // elementele între ele: aliniere după primul ales, aceeași mărime, distribuire
  'ob-left': '<path d="M4 3v18"/><rect x="7" y="6" width="12" height="4" rx="1"/><rect x="7" y="14" width="7" height="4" rx="1"/>',
  'ob-center': '<path d="M12 3v18" stroke-dasharray="2 2"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
  'ob-right': '<path d="M20 3v18"/><rect x="5" y="6" width="12" height="4" rx="1"/><rect x="10" y="14" width="7" height="4" rx="1"/>',
  'ob-top': '<path d="M3 4h18"/><rect x="6" y="7" width="4" height="12" rx="1"/><rect x="14" y="7" width="4" height="7" rx="1"/>',
  'ob-middle': '<path d="M3 12h18" stroke-dasharray="2 2"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
  'ob-bottom': '<path d="M3 20h18"/><rect x="6" y="5" width="4" height="12" rx="1"/><rect x="14" y="10" width="4" height="7" rx="1"/>',
  'same-w': '<rect x="5" y="5" width="14" height="5" rx="1"/><rect x="5" y="14" width="14" height="5" rx="1"/><path d="M3 3v18M21 3v18" stroke-dasharray="2 2"/>',
  'same-h': '<rect x="5" y="5" width="5" height="14" rx="1"/><rect x="14" y="5" width="5" height="14" rx="1"/><path d="M3 3h18M3 21h18" stroke-dasharray="2 2"/>',
  'dist-h': '<rect x="3" y="8" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="8" rx="1"/><rect x="17" y="8" width="4" height="8" rx="1"/><path d="M3 4h18M3 20h18" stroke-dasharray="2 2"/>',
  'dist-v': '<rect x="8" y="3" width="8" height="4" rx="1"/><rect x="8" y="10" width="8" height="4" rx="1"/><rect x="8" y="17" width="8" height="4" rx="1"/><path d="M4 3v18M20 3v18" stroke-dasharray="2 2"/>',
  // adâncimea: în față de tot / un nivel în față / un nivel în spate / în spate de tot (elementul ales e plin)
  'z-front': '<rect x="3" y="3" width="10" height="10" rx="1" stroke-dasharray="2 2"/><rect x="11" y="11" width="10" height="10" rx="1" stroke-dasharray="2 2"/><rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor"/>',
  'z-up': '<rect x="3" y="3" width="11" height="11" rx="1" stroke-dasharray="2 2"/><rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor"/>',
  'z-down': '<rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor"/><rect x="3" y="3" width="11" height="11" rx="1" fill="var(--surface, #fff)"/>',
  'z-back': '<rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor"/><rect x="3" y="3" width="10" height="10" rx="1" fill="var(--surface, #fff)"/><rect x="11" y="11" width="10" height="10" rx="1" fill="var(--surface, #fff)"/>',
  // culorile: textul (A) și fondul (găleata)
  'c-text': '<path d="M6 17L12 4l6 13M8.5 12h7"/>',
  'c-fill': '<path d="M5 11l7-7 7 7-7 7z"/><path d="M20 15c0 1.5-1 2.5-1 3.5a1 1 0 002 0c0-1-1-2-1-3.5z"/>',
  dashboard: '<rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/>',
};

export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'i');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = IC[name] || '';
  return s;
}

// ---- Mesaje scurte
// act: { label, run, ms } – buton în mesaj (ex. „Anulează”), mesajul rămâne ms (implicit 10 s).
export function toast(msg, kind = '', act = null) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const hide = () => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); };
  const t = h('div', { class: 'toast ' + kind + (act ? ' act' : ''), role: 'status' }, h('span', {}, msg),
    act ? h('button', { type: 'button', class: 'toast-btn', onclick: () => { hide(); act.run(); } }, act.label) : null);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(hide, act ? act.ms || 10000 : kind === 'err' ? 3500 : 2400);
}

// ---- Dialoguri. Fiecare dialog deschis adaugă o intrare în istoric,
// astfel încât butonul „Înapoi” al telefonului închide dialogul, nu pagina.
const stack = [];
let popWaiter = null;
window.addEventListener('popstate', () => {
  if (popWaiter) { const w = popWaiter; popWaiter = null; w(); return; }
  const top = stack[stack.length - 1];
  if (top) top.close(undefined, true);
});
export const isModalOpen = () => stack.length > 0;

// buttons: [{label, value, cls, check}] — value poate fi funcție; check() întoarce false pentru a bloca închiderea.
// ---- Indicațiile de utilizare, restrânse: un buton mic „?” lângă titlul zonei la care se referă arată / ascunde
// textul, chiar sub titlu. Fără un titlu potrivit, „?” stă în bara de sus a ecranului (helpAction) și arată textul
// într-o fereastră. Avertismentele și stările (ex. „Nicio valoare încă”) rămân la vedere: nu trec pe aici.
// helpPair(...texte) -> { btn, box, setOpen } sau null (fără text); textele goale se sar.
export function helpPair(...texts) {
  const list = texts.flat(Infinity).filter(Boolean);
  if (!list.length) return null;
  const box = h('div', { class: 'help-box', hidden: true }, list.map(x => h('p', {}, x)));
  const setOpen = on => { box.hidden = !on; btn.classList.toggle('on', on); btn.setAttribute('aria-expanded', String(on)); };
  const btn = h('button', {
    type: 'button', class: 'help-btn', 'aria-label': 'Ajutor', title: 'Ajutor', 'aria-expanded': 'false',
    onclick: e => { e.stopPropagation(); e.preventDefault(); setOpen(box.hidden); },
  }, '?');
  return { btn, box, setOpen };
}
// Un titlu cu „?” la capăt și caseta lui dedesubt: [titlul, caseta]. attrs: atributele titlului (ex. clasa).
export function helpTitle(tag, attrs, title, ...texts) {
  const p = helpPair(...texts);
  if (!p) return [h(tag, attrs, title), null];
  return [h(tag, { ...attrs, class: ((attrs?.class || '') + ' has-help').trim() }, title, p.btn), p.box];
}
// Butonul „?” din bara de sus (ctx.setActions): textul într-o fereastră.
export const helpAction = (title, ...texts) => ({
  icon: 'help', label: 'Ajutor', run: () => modal({
    title, body: h('div', { class: 'help-pop' }, texts.flat(Infinity).filter(Boolean).map(x => h('p', {}, x))),
    buttons: [{ label: 'Am înțeles', value: true, cls: 'primary' }],
  }),
});

// help: textele de ajutor ale ferestrei (un „?” lângă titlu).
export function modal({ title, body, buttons = [], cls = '', onClose, help = null } = {}) {
  return new Promise(resolve => {
    const back = h('div', { class: 'modal-back ' + cls });
    const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
    back.append(box);
    let closed = false;
    const entry = {
      async close(v, fromPop) {
        if (closed) return;
        closed = true;
        stack.splice(stack.indexOf(entry), 1);
        try { onClose?.(); } catch { /* ignorat */ }
        back.classList.remove('show');
        setTimeout(() => back.remove(), 200);
        if (!fromPop) await new Promise(r => { popWaiter = r; history.back(); });
        resolve(v);
      },
    };
    const close = v => entry.close(v);
    if (title) box.append(...helpTitle('h2', { class: 'modal-title' }, title, help || []).filter(Boolean));
    if (body) box.append(typeof body === 'function' ? body(close) : body);
    if (buttons.length) {
      box.append(h('div', { class: 'modal-btns' }, buttons.map(b => h('button', {
        type: 'button', class: 'btn ' + (b.cls || ''),
        onclick: async () => {
          if (b.check && !(await b.check())) return;
          close(typeof b.value === 'function' ? b.value() : b.value);
        },
      }, b.label))));
    }
    back.addEventListener('click', e => { if (e.target === back) close(undefined); });
    stack.push(entry);
    history.pushState({ modal: true }, '');
    document.getElementById('overlays').append(back);
    requestAnimationFrame(() => back.classList.add('show'));
  });
}

export const alertBox = (msg, title) =>
  modal({ title, body: h('p', { class: 'msg' }, msg), buttons: [{ label: 'OK', value: true, cls: 'primary' }] });

// cancelLabel: textul butonului care închide fără să facă nimic (altul decât okLabel, ca să nu fie două butoane la fel)
export const confirmBox = (msg, okLabel = 'OK', danger = false, cancelLabel = 'Renunță') =>
  modal({
    body: h('p', { class: 'msg' }, msg),
    buttons: [{ label: cancelLabel, value: false, cls: 'ghost' }, { label: okLabel, value: true, cls: danger ? 'danger' : 'primary' }],
  }).then(v => !!v);

export function promptBox(title, value = '', { placeholder = '', okLabel = 'OK' } = {}) {
  const inp = h('input', { type: 'text', value, placeholder, enterkeyhint: 'done' });
  return modal({
    title,
    body: close => {
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); close(inp.value.trim() || null); } });
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
      return h('div', { class: 'stack' }, inp);
    },
    buttons: [{ label: 'Renunță', value: null, cls: 'ghost' }, { label: okLabel, value: () => inp.value.trim() || null, cls: 'primary' }],
  });
}

// Meniu de jos. items: [{label, sub, icon, danger, run, value, on, aside}] (sub = rând mic de descriere) — întoarce elementul ales după ce l-a rulat.
// aside: { icon, label, run } – buton mic în dreapta elementului (ex. „Scoate din favorite”); închide meniul și rulează.
export async function sheet(title, items) {
  const chosen = await modal({
    title, cls: 'sheet',
    body: close => h('div', { class: 'sheet-list' }, items.filter(Boolean).map(it => {
      const main = h('button', {
        type: 'button', class: 'sheet-item' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''), onclick: () => close(it),
      }, it.icon ? icon(it.icon) : h('span', { class: 'i' }),
      h('span', { class: 'grow' }, it.sub ? [h('span', { class: 'sheet-l' }, it.label), h('small', { class: 'sheet-sub' }, it.sub)] : it.label),
      it.on ? icon('check') : null);
      if (!it.aside) return main;
      return h('div', { class: 'sheet-row' }, main, h('button', {
        type: 'button', class: 'icon-btn sheet-aside', 'aria-label': it.aside.label, title: it.aside.label,
        onclick: () => close({ ...it, run: it.aside.run, aside: true }),
      }, icon(it.aside.icon || 'x')));
    })),
  });
  if (chosen?.run) await chosen.run();
  return chosen;
}

export const choose = (title, options) => sheet(title, options).then(it => it?.value);

// ---- Elemente mici
export const fab = (onclick, name = 'plus', label = 'Adaugă') =>
  h('button', { class: 'fab', type: 'button', 'aria-label': label, onclick }, icon(name));

export const emptyState = (title, text) =>
  h('div', { class: 'empty' }, h('div', { class: 'empty-t' }, title), text ? h('div', { class: 'empty-s' }, text) : null);

export function switchEl(checked, onchange) {
  const cb = h('input', { type: 'checkbox', checked: !!checked });
  cb.addEventListener('change', () => onchange?.(cb.checked));
  const el = h('span', { class: 'switch' }, cb, h('span', { class: 'track' }));
  el.input = cb;
  return el;
}

// Rând cu etichetă + comutator, legat la obj[key].
export const swRow = (label, obj, key, after) =>
  h('label', { class: 'swrow' }, h('span', { class: 'grow' }, label), switchEl(obj[key], v => { obj[key] = v; after?.(v); }));

export const fieldRow = (label, ...ctl) => h('div', { class: 'frow' }, h('label', { class: 'flabel' }, label), ...ctl);

export function listItem({ title, sub, ic, onclick, menu, extra }) {
  return h('div', { class: 'card tap', onclick },
    ic ? h('div', { class: 'card-ic' }, icon(ic)) : null,
    h('div', { class: 'grow' }, h('div', { class: 'ttl' }, title), sub ? h('div', { class: 'sub' }, sub) : null),
    extra || null,
    menu ? h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': 'Opțiuni',
      onclick: e => { e.stopPropagation(); menu(); },
    }, icon('more')) : null);
}

export function viewImage(src) {
  return modal({ cls: 'image-view', body: close => h('img', { src, onclick: () => close() }) });
}

export function download(name, text, mime = 'application/json') {
  const blob = text instanceof Blob ? text : new Blob([text], { type: mime });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

export function pickFile(accept = '.json,application/json') {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept, style: 'display:none' });
    inp.addEventListener('change', () => { res(inp.files[0] || null); inp.remove(); });
    document.body.append(inp);
    inp.click();
  });
}
