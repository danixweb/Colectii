// Editorul de formule din Design: textul formulei, tipul rezultatului, verificare pe loc,
// rezultatul pe ultimele înregistrări, câmpuri, funcții pe categorii (cu descriere și exemplu),
// operatori și formule gata făcute.
import { h, icon, helpPair } from './ui.js';
import { TYPES, getVal, show, checkFormula, ftype, isEmpty, formulaRaw, subTable } from './fields.js';
import { FUNCTIONS, CATEGORIES, RESULT_TYPES, EXAMPLES, guessType } from './formula.js';
import { EXPR_HELP } from './expr.js';

const MEDIA = ['photo', 'signature', 'password'];
const KIND = {
  date: f => ['date', 'datetime'].includes(ftype(f)),
  num: f => ['int', 'decimal', 'currency', 'autonumber', 'formula'].includes(ftype(f)),
  text: f => ['text', 'textarea', 'email', 'phone', 'url', 'barcode'].includes(ftype(f)),
  any: f => !MEDIA.includes(f.type),
};

// t: tabelul; fd: câmpul editat (ciornă); records: înregistrările (pentru previzualizare);
// onType: apelat când se schimbă tipul rezultatului (Design își redesenează opțiunile de afișare).
// opts.report: editorul unui control calculat din formular / raport (apare categoria „Raport / formular”);
// opts.check(src) -> null | { message, pos } și opts.preview(src) -> text înlocuiesc verificarea și rezultatul
// câmpului calculat; opts.noType ascunde tipul rezultatului.
export const REPORT_CAT = 'Raport / formular';
export function formulaEditor(t, fd, records, onType, opts = {}) {
  if (!fd.fres) fd.fres = 'number';
  const tt = () => ({ ...t, fields: t.fields.some(x => x.id === fd.id) ? t.fields.map(x => (x.id === fd.id ? fd : x)) : [...t.fields, fd] });
  const others = t.fields.filter(x => x.id !== fd.id && !MEDIA.includes(x.type));

  const ta = h('textarea', {
    class: 'fx-src', rows: 3, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off',
    placeholder: 'ex. [Cantitate] * [Preț]', value: fd.formula || '',
  });
  const msg = h('div', { class: 'fx-msg' });
  const prev = h('div', { class: 'fx-prev' });
  const typeSel = h('select', {
    onchange: e => { fd.fres = e.target.value; check(); onType?.(); },
  }, RESULT_TYPES.map(([k, l]) => h('option', { value: k, selected: fd.fres === k }, l)));

  // ---- verificare + previzualizare
  let timer = null;
  function check() {
    clearTimeout(timer);
    const src = fd.formula || '';
    if (!src.trim()) { msg.className = 'fx-msg'; msg.replaceChildren('Scrie formula sau alege din liste.'); prev.replaceChildren(); return; }
    const tab = tt();
    const bad = opts.check ? opts.check(src) : checkFormula(tab, fd, src);
    if (bad) {
      msg.className = 'fx-msg err';
      msg.replaceChildren(icon('warn'), h('span', {}, bad.message + (bad.pos != null && bad.pos >= 0 ? ` (la poziția ${bad.pos + 1})` : '')));
      if (bad.pos != null && bad.pos >= 0) msg.append(h('button', { type: 'button', class: 'linkbtn', onclick: () => { ta.focus(); ta.setSelectionRange(bad.pos, Math.min(src.length, bad.pos + 1)); } }, 'Arată'));
      prev.replaceChildren();
      return;
    }
    msg.className = 'fx-msg ok';
    msg.replaceChildren(icon('check'), h('span', {}, 'Formula este corectă'));
    preview(tab);
  }
  function preview(tab) {
    if (opts.preview) {
      let v;
      try { v = opts.preview(fd.formula || ''); } catch (e) { v = e.message; }
      prev.replaceChildren(h('div', { class: 'fx-prow' }, h('span', { class: 'muted' }, 'Rezultatul'), v ? h('b', {}, v) : h('span', { class: 'muted' }, '(gol)')));
      return;
    }
    const recs = records.slice().sort((a, b) => (b.seq || 0) - (a.seq || 0)).slice(0, 3);
    if (!recs.length) { prev.replaceChildren(h('p', { class: 'muted small' }, 'Rezultatul se va vedea aici după ce tabelul are înregistrări.')); return; }
    const titleF = tab.fields.find(x => x.showInList && !MEDIA.includes(x.type) && x.id !== fd.id) || others[0];
    let guess = null;
    const rows = recs.map(r => {
      let out, raw;
      try {
        raw = formulaRaw(tab, r, fd);
        guess = guess || (raw == null || raw === '' ? null : guessType(raw));
        const v = getVal(tab, r, fd);
        out = isEmpty(v) ? h('span', { class: 'muted' }, '(gol)') : h('b', {}, show(fd, v));
      } catch (e) {
        out = h('span', { class: 'err' }, e.message);
      }
      return h('div', { class: 'fx-prow' }, h('span', { class: 'muted' }, (titleF ? show(titleF, getVal(tab, r, titleF)) : '') || `#${r.seq || ''}`), out);
    });
    prev.replaceChildren(h('div', { class: 'muted small' }, 'Rezultatul pe ultimele înregistrări:'), ...rows);
    if (guess && guess !== fd.fres) {
      const label = RESULT_TYPES.find(x => x[0] === guess)[1];
      prev.append(h('div', { class: 'fx-hint' }, `Rezultatul pare de tip „${label}”. `,
        h('button', { type: 'button', class: 'linkbtn', onclick: () => { fd.fres = guess; typeSel.value = guess; check(); onType?.(); } }, 'Folosește acest tip')));
    }
  }
  ta.addEventListener('input', () => { fd.formula = ta.value; clearTimeout(timer); timer = setTimeout(check, 250); });

  // ---- inserare în formulă, la cursor
  function insert(text, caretBack = 0) {
    const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
    const before = ta.value.slice(0, a), after = ta.value.slice(b);
    if (/\s$/.test(before) || !before) text = text.replace(/^\s+/, ''); // fără spații duble
    const sp = before && !/[\s(;[]$/.test(before) && !/^[\s)\];]/.test(text) ? ' ' : '';
    ta.value = before + sp + text + after;
    const pos = a + sp.length + text.length - caretBack;
    fd.formula = ta.value;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    check();
  }

  // ---- panouri: câmpuri, funcții pe categorii, operatori, exemple
  const tabs = ['Câmpuri', ...(opts.report ? [REPORT_CAT] : []), ...CATEGORIES, 'Operatori', 'Exemple'];
  let cur = 'Câmpuri';
  const tabBar = h('div', { class: 'fx-tabs', role: 'tablist' });
  // regulile de scriere: sub „?”, la capătul filelor
  const fxHelp = helpPair('Câmpurile se scriu între [ ], textele între ghilimele, argumentele se despart cu „;”.',
    'Numele funcțiilor sunt ca în Excel. Valorile goale contează 0 la calcule și text gol la texte.');
  const panel = h('div', { class: 'fx-panel' });
  function drawTabs() {
    tabBar.replaceChildren(...tabs.map(k => h('button', {
      type: 'button', role: 'tab', class: 'fx-tab' + (k === cur ? ' on' : ''), 'aria-selected': String(k === cur),
      onclick: () => { cur = k; drawTabs(); },
    }, k)), fxHelp.btn);
    panel.replaceChildren(...drawPanel());
  }
  function drawPanel() {
    if (cur === 'Câmpuri') {
      if (!others.length) return [h('p', { class: 'muted small' }, 'Tabelul nu are alte câmpuri.')];
      return [h('div', { class: 'chips' }, others.map(x => h('button', { type: 'button', class: 'chip', onclick: () => insert(`[${x.name}]`) },
        x.name, h('span', { class: 'fx-type' }, x.type === 'formula' ? 'calculat' : TYPES[x.type]?.label || x.type)))),
        // subtabele: valorile unui câmp din înregistrările subtabelului, într-o funcție (sumă, medie, min, max)
        ...others.filter(x => x.type === 'subtable' && subTable(x.sub.tid)).map(x => {
          const ct = subTable(x.sub.tid);
          const nums = ct.fields.filter(c => KIND.num(c));
          return h('div', { class: 'stack' },
            h('p', { class: 'muted small' }, `Din subtabelul „${x.name}”: [${x.name}] = numărul înregistrărilor; sumă pe un câmp:`),
            h('div', { class: 'chips' }, (nums.length ? nums : ct.fields.filter(c => !MEDIA.includes(c.type))).map(c => h('button', {
              type: 'button', class: 'chip', onclick: () => insert(KIND.num(c) ? `SUM([${x.name}.${c.name}])` : `[${x.name}.${c.name}]`),
            }, KIND.num(c) ? `SUM(${c.name})` : c.name))));
        }),
        h('p', { class: 'muted small' }, 'Atinge un câmp ca să-l pui în formulă, la cursor.')];
    }
    if (cur === 'Operatori') {
      const ops = [['+', 'adunare; dată + zile = dată'], ['-', 'scădere; dată − dată = zile'], ['*', 'înmulțire'], ['/', 'împărțire'],
        ['^', 'putere'], ['%', 'restul împărțirii'], ['&', 'lipește texte'], ['( )', 'paranteze'], [';', 'desparte argumentele'],
        ['=', 'egal'], ['<>', 'diferit'], ['<', 'mai mic'], ['>', 'mai mare'], ['<=', 'mai mic sau egal'], ['>=', 'mai mare sau egal'],
        ['" "', 'text între ghilimele'], ['DA', 'valoarea Da'], ['NU', 'valoarea Nu']];
      return [h('div', { class: 'fx-ops' }, ops.map(([o, d]) => h('button', {
        type: 'button', class: 'fx-op',
        onclick: () => (o === '( )' ? insert('()', 1) : o === '" "' ? insert('""', 1) : insert(o === ';' ? '; ' : ` ${o} `)),
      }, h('b', {}, o), h('span', {}, d))))];
    }
    if (cur === 'Exemple') {
      const list = EXAMPLES.map(ex => {
        const used = new Set();
        const pick = ex.need.map(k => { const f = others.find(x => KIND[k](x) && !used.has(x.id)); if (f) used.add(f.id); return f; });
        if (pick.some(x => !x)) return null;
        const f = ex.f.replace(/\{(\d)\}/g, (m, i) => `[${pick[+i].name}]`);
        return h('button', {
          type: 'button', class: 'fx-fn',
          onclick: () => {
            ta.value = f; fd.formula = f;
            if (fd.fres !== ex.type) { fd.fres = ex.type; typeSel.value = ex.type; onType?.(); }
            check(); ta.focus();
          },
        }, h('b', {}, ex.name), h('code', {}, f));
      }).filter(Boolean);
      return list.length
        ? [h('p', { class: 'muted small' }, 'Atinge un exemplu ca să înlocuiască formula. Sunt folosite câmpurile tale potrivite; le poți schimba apoi.'), ...list]
        : [h('p', { class: 'muted small' }, 'Adaugă întâi câmpuri (numere, date, text) ca să apară exemple potrivite.')];
    }
    if (cur === REPORT_CAT) {
      return [h('p', { class: 'muted small' }, 'În formulare și rapoarte, o casetă calculată începe cu „=”. Totalurile din subsol se fac pe înregistrările grupei sau ale raportului.'),
        ...EXPR_HELP.map(x => h('button', { type: 'button', class: 'fx-fn', onclick: () => insert(x.ins, x.back || 0) },
          h('b', {}, x.sig), h('span', {}, x.desc), h('code', {}, x.ex)))];
    }
    const fns = Object.values(FUNCTIONS).filter(f => f.cat === cur);
    return fns.map(fn => h('button', {
      type: 'button', class: 'fx-fn',
      onclick: () => insert(fn.max === 0 ? `${fn.name}()` : `${fn.name}()`, fn.max === 0 ? 0 : 1),
    }, h('b', {}, fn.sig), h('span', {}, fn.desc), h('code', {}, fn.ex)));
  }
  drawTabs();
  check();

  return h('div', { class: 'fx' },
    ta, msg,
    opts.noType ? null : h('div', { class: 'frow' }, h('label', { class: 'flabel' }, 'Tipul rezultatului'), typeSel),
    prev, tabBar, fxHelp.box, panel);
}
