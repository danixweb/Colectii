// Router pe hash, cu „gardă” la ieșirea din ecran (folosită de formular pentru câmpurile Necesare).
import { h, icon } from './ui.js';

let routes = [];
let current = null;
let lastHash = null;
let token = 0;
const navStack = [];
const kindOf = s => s.replace(/\/r\/[^/]+$/, '/r/*');

const $ = id => document.getElementById(id);

function makeCtx(my) {
  const live = () => my === token;
  return {
    back: null,
    canLeave: null,
    destroy: null,
    setTitle(t) { if (live()) { $('title').textContent = t; document.title = t + ' · Colecții'; } },
    setActions(list) {
      if (!live()) return;
      $('topActions').replaceChildren(...list.filter(Boolean).map(b => h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': b.label, title: b.label, onclick: b.run,
      }, icon(b.icon))));
    },
  };
}

export async function render() {
  const hash = location.hash || '#/';
  lastHash = hash;
  // ține evidența drumului parcurs, pentru butonul Înapoi din bara de sus
  if (navStack.length > 1 && navStack[navStack.length - 2] === hash) navStack.pop();
  else if (navStack.length && kindOf(navStack[navStack.length - 1]) === kindOf(hash)) navStack[navStack.length - 1] = hash;
  else if (navStack[navStack.length - 1] !== hash) navStack.push(hash);

  try { current?.destroy?.(); } catch (e) { console.error(e); }
  const my = ++token;
  const ctx = makeCtx(my);
  current = ctx;
  const view = $('view');
  const el = h('div', { class: 'screen' });
  view.replaceChildren(el);
  document.body.style.setProperty('--foot', '0px');
  ctx.setActions([]);
  ctx.setTitle('');
  for (const [re, fn] of routes) {
    const m = re.exec(hash);
    if (!m) continue;
    try {
      await fn(ctx, el, ...m.slice(1).map(decodeURIComponent));
    } catch (e) {
      console.error(e);
      el.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'empty-t' }, 'A apărut o eroare'), h('div', { class: 'empty-s' }, String(e.message || e))));
    }
    if (my === token) $('btnBack').hidden = !ctx.back;
    return;
  }
  location.replace('#/');
}

export function start(list) {
  routes = list;
  window.addEventListener('hashchange', async () => {
    if (location.hash === lastHash) return;
    if (current?.canLeave) {
      const ok = await current.canLeave();
      if (!ok) { history.pushState(null, '', lastHash); return; }
    }
    render();
  });
  $('btnBack').addEventListener('click', () => goBack(current?.back));
  render();
}

export const go = hash => { location.hash = hash; };
export const replace = hash => { location.replace(hash); };

export function goBack(fallback = '#/') {
  if (navStack.length > 1) history.back();
  else location.replace(fallback);
}

// Schimbă adresa fără a reîncărca ecranul (ex. după salvarea unei înregistrări noi).
export function setHashSilently(hash) {
  history.replaceState(history.state, '', hash);
  lastHash = hash;
  if (navStack.length) navStack[navStack.length - 1] = hash;
}
