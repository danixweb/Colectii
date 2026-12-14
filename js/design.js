// Ecranul de design al tabelului și editorul de câmp (la runtime).
import * as db from './db.js';
import { h, icon, toast, confirmBox, fab, emptyState, swRow, fieldRow, switchEl, modal, promptBox, helpPair, helpAction } from './ui.js';
import { go, goBack, replace } from './nav.js';
import { loadTable, cache } from './state.js';
import { VALUE_COLORS, inkOn } from './fields.js';
import { TYPES, GROUPS, isChoice, isMulti, choiceStyles, can, defModes, DEF_LABELS, newField, parseValue, toRaw, isEmpty, checkFormula, ftype, show, computeTotals } from './fields.js';
import { formulaEditor } from './formulaeditor.js';
import { buildInput } from './inputs.js';
import { norm } from './format.js';
import { ALIGNS, MAX_ROWS, cardLayout, renderCardRows, renderTotals } from './layout.js';
import { ruleOps, ruleValueField, ruleLabel, DEFAULT_COLORS } from './rules.js';
import { allTables, findTable, fillRefNames, tableLabel, tableSelect } from './tableref.js';
import { PDF_PRESETS, pdfSize } from './media.js';
import { listRelated } from './related.js';
import { loadSubs, createSubtable, syncLinks } from './subtable.js';
import { formsSection } from './formeditor.js';
import { render as rerender } from './nav.js';

export function notFound(ctx, el) {
  ctx.setTitle('Negăsit');
  ctx.back = '#/';
  el.append(emptyState('Elementul nu mai există', 'Poate a fost șters.'));
}

// ================= Design tabel =================
export async function screenDesign(ctx, el, tid) {
  const t = await loadTable(tid);
  if (!t) return notFound(ctx, el);
  await loadSubs(t, cache); // numărul înregistrărilor din subtabele (previzualizare, formule)
  const parent = t.parentTid ? await db.getTabel(t.parentTid) : null;
  ctx.setTitle('Design · ' + (parent ? `${parent.name} › ${t.name}` : t.name));
  // subtabelul se editează din tabelul lui; datele lui se văd în formularul înregistrării master
  ctx.back = parent ? `#/t/${parent.id}/design` : '#/t/' + tid;
  ctx.setActions([helpAction('Design', 'Atinge un câmp pentru a-i edita proprietățile. Trage de ⋮⋮ pentru a schimba ordinea.'),
    parent ? null : { icon: 'table', label: 'Vezi datele', run: () => go('#/t/' + tid) }]);
  if (parent) el.append(h('p', { class: 'infobox small' }, `Subtabel al tabelului „${parent.name}”. Înregistrările lui se adaugă din formularul fiecărei înregistrări din „${parent.name}”.`));

  if (!t.fields.length) el.append(emptyState('Niciun câmp', 'Apasă + pentru a adăuga primul câmp.'));
  else {
    // previzualizare: cum arată un card din listă și totalurile (după pozițiile stabilite)
    const last = cache.records.reduce((m, r) => (!m || (r.seq || 0) > (m.seq || 0) ? r : m), null);
    const tot = computeTotals(t, cache.records);
    const pvRel = await listRelated(t); // valorile asociate (sub câmp sau pe rândul lor)
    el.append(h('div', { class: 'preview' },
      h('div', { class: 'muted small' }, last ? 'Cum arată în listă (ultima înregistrare):' : 'Cum arată în listă:'),
      h('div', { class: 'card rec' }, h('div', { class: 'grow' }, renderCardRows(t, last || { data: {} }, cardLayout(t, [...pvRel.values()].flat()), { sample: !last, rel: pvRel }))),
      tot.length ? h('div', { class: 'totals-pv' }, renderTotals(tot)) : null));
  }
  const list = h('div', { class: 'flist' });
  el.append(list);

  const all = await allTables();
  const srcName = async L => tableLabel(await findTable(L, all), t.colectieId, all);
  for (const f of t.fields) {
    const flags = [];
    if (isChoice(f) && f.list?.on) flags.push(f.list.multi ? 'alegere multiplă din listă' : 'alegere din listă');
    if (isChoice(f) && f.lookup?.on) flags.push(`alegere din „${await srcName(f.lookup)}”`);
    if (f.lookup?.on && f.lookup.show?.length) flags.push(`+${f.lookup.show.length} asociate`);
    if (f.def?.mode && f.def.mode !== 'none') flags.push('implicit');
    if (f.unique) flags.push('unic');
    if (f.readOnly) flags.push('doar citire');
    if (f.type === 'bool' && f.boolStyle === 'checkbox') flags.push('bifă');
    if (f.group) flags.push('grupat');
    if (f.rules?.length) flags.push('culori');
    if (f.showInList && f.listEdit && can.listEdit(f.type) && !f.readOnly) flags.push('editabil în listă');
    if (Object.values(f.totals || {}).some(Boolean)) flags.push('Σ');
    if (!f.showInList) flags.push('ascuns în listă');
    if (f.type === 'subtable') { const st = all.flatMap(x => x.tabs).find(x => x.id === f.sub.tid); flags.unshift(st ? `${st.fields.length} câmpuri` : 'tabel lipsă'); }
    const open = () => go(`#/t/${tid}/camp/${f.id}`);
    const item = h('div', { class: 'card fitem', 'data-id': f.id },
      h('span', { class: 'drag', 'aria-label': 'Mută' }, icon('drag')),
      h('div', { class: 'grow tap', onclick: open },
        h('div', { class: 'ttl' }, f.name, f.required && can.require(f.type) ? h('span', { class: 'req' }, ' *') : null),
        h('div', { class: 'sub' }, (isChoice(f) ? `Alegere (${TYPES[f.type]?.label})` : TYPES[f.type]?.label) + (flags.length ? ' · ' + flags.join(' · ') : ''))),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Editează', onclick: open }, icon('edit')));
    makeDraggable(item, list, async () => {
      const ids = [...list.children].map(c => c.dataset.id);
      t.fields.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      await db.saveTabel(t);
    });
    list.append(item);
  }
  // formularele create pentru tabel (machete pentru ecran)
  if (t.fields.length) el.append(formsSection(t, () => rerender()));
  el.append(fab(() => go(`#/t/${tid}/camp/new`), 'plus', 'Câmp nou'));
}

function makeDraggable(item, list, onDrop) {
  const handle = item.querySelector('.drag');
  handle.addEventListener('pointerdown', e => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    item.classList.add('dragging');
    const startOrder = [...list.children].map(c => c.dataset.id).join();
    const move = ev => {
      const y = ev.clientY;
      let before = null;
      for (const s of list.children) {
        if (s === item) continue;
        const r = s.getBoundingClientRect();
        if (y < r.top + r.height / 2) { before = s; break; }
      }
      if (before !== item.nextSibling) list.insertBefore(item, before);
      // derulare automată la margini
      if (y < 90) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 60) window.scrollBy(0, 12);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      item.classList.remove('dragging');
      if ([...list.children].map(c => c.dataset.id).join() !== startOrder) onDrop();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}

// ================= Editor câmp =================
// Grupele de proprietăți deschise / închise (păstrate pe telefon). Implicit: „General” deschisă, restul închise.
const SEC_KEY = 'colectii.secOpen';
const secState = () => { try { return JSON.parse(localStorage.getItem(SEC_KEY) || '{}') || {}; } catch { return {}; } };
const secOpen = title => secState()[title] ?? title === 'General';
function setSecOpen(title, open) {
  const s = secState();
  s[title] = open;
  try { localStorage.setItem(SEC_KEY, JSON.stringify(s)); } catch { /* spațiu plin: nu contează */ }
}

export async function screenCamp(ctx, el, tid, fid) {
  const t = await loadTable(tid);
  if (!t) return notFound(ctx, el);
  const isNewF = fid === 'new';
  const orig = isNewF ? null : t.fields.find(f => f.id === fid);
  if (!isNewF && !orig) { location.replace(`#/t/${tid}/design`); return; }
  const fd = isNewF
    ? { ...newField('text'), showInList: t.fields.filter(f => f.showInList).length < 4 }
    : structuredClone(orig);
  if (!fd.lookup) fd.lookup = newField().lookup;
  // categoria fiecărei valori a listei, ținută în paralel cu fd.list.values cât timp se editează (vezi save)
  let vcat = fd.list.values.map(v => fd.choice.catOf?.[norm(v)] || '');
  const start = JSON.stringify(fd);
  // culoarea fiecărei valori, la fel, în paralel
  let vcol = fd.list.values.map(v => fd.choice.colorOf?.[norm(v)] || '');
  const startCat = JSON.stringify(vcat) + JSON.stringify(vcol);
  // tabelele din care se pot lua valori: din toate colecțiile, fără tabelul însuși
  const all = await allTables();
  const otherTabs = all.flatMap(x => x.tabs).filter(x => x.id !== t.id);
  // sursa găsită după nume (ex. structură deschisă pe alt telefon): se leagă pe id-ul actual
  if (fd.lookup.on && !otherTabs.some(x => x.id === fd.lookup.tid)) {
    const found = await findTable(fd.lookup, all);
    if (found && found.id !== t.id) { await fillRefNames(fd.lookup, all); }
  }
  let done = false;
  let defCtl = null;
  // subtabel: tabelul intern (legăturile master → subtabel se păstrează în el)
  await loadSubs(t, cache);
  const ctab = fd.type === 'subtable' && fd.sub.tid ? await db.getTabel(fd.sub.tid) : null;
  const links = structuredClone(ctab?.link || []);
  const startLinks = JSON.stringify(links);

  ctx.setTitle(isNewF ? 'Câmp nou' : 'Câmp · ' + orig.name);
  ctx.back = `#/t/${tid}/design`;
  ctx.setActions([{ icon: 'check', label: 'Salvează', run: save }]);
  // Ieșirea: întreabă doar dacă ce e pe ecran diferă și de început, și de câmpul salvat acum în tabel
  // (o salvare reușită nu mai cere confirmare, chiar dacă ecranul n-a apucat să se închidă)
  const savedSame = async () => { const sf = isNewF ? null : (await db.getTabel(tid))?.fields.find(f => f.id === fd.id); return !!sf && JSON.stringify(sf) === JSON.stringify(fd); };
  ctx.canLeave = async () => done || (JSON.stringify(fd) === start && JSON.stringify(vcat) + JSON.stringify(vcol) === startCat && JSON.stringify(links) === startLinks)
    || (await savedSame())
    || confirmBox('Ai modificări nesalvate. Ieși fără să le salvezi?', 'Ieși fără salvare', true);

  const box = h('div', { class: 'editor' });
  el.append(box, h('div', { class: 'savebar' },
    h('button', { type: 'button', class: 'btn primary block', onclick: save }, icon('check'), 'Salvează câmpul')));

  // Grupă de proprietăți retractabilă: atingerea titlului o strânge / desface; starea se reține pe telefon.
  // Lângă titlu: rezumatul a ce e setat (SUMMARY), actualizat la fiecare modificare din grupă.
  // help(text): indicația grupei, ascunsă sub „?” în bara titlului (atingerea deschide și grupa).
  const sec = (title, ...children) => {
    const all = children.flat(Infinity);
    const hp = helpPair(all.filter(x => x?.help).map(x => x.help));
    const body = h('div', { class: 'sec-b' }, hp?.box, all.filter(x => !x?.help));
    const sum = h('span', { class: 'sec-sum' });
    const upd = () => { sum.textContent = SUMMARY[title]?.() || ''; };
    const head = h('button', {
      type: 'button', class: 'sec-h', 'aria-expanded': String(secOpen(title)),
      onclick: e => { e.stopPropagation(); setOpen(el.classList.contains('closed')); },
    }, h('h3', {}, title), sum, icon('down'));
    const setOpen = open => { el.classList.toggle('closed', !open); head.setAttribute('aria-expanded', String(open)); setSecOpen(title, open); };
    if (hp) hp.btn.addEventListener('click', () => { if (!hp.box.hidden) setOpen(true); });
    const el = h('section', { class: 'sec' + (secOpen(title) ? '' : ' closed'), oninput: upd, onchange: upd, onclick: () => setTimeout(upd) },
      hp ? h('div', { class: 'sec-hrow' }, head, hp.btn) : head,
      body);
    el.append = (...a) => body.append(...a); // conținutul adăugat ulterior intră în corpul grupei
    upd();
    return el;
  };
  // Rezumatul fiecărei grupe (ce e setat), afișat lângă titlu.
  const yes = (...a) => a.filter(Boolean).join(', ');
  const SUMMARY = {
    'Reguli': () => yes(fd.required && 'necesar', fd.readOnly && 'doar citire', fd.unique && 'unic'),
    'Alegere': () => yes(fd.lookup.on ? 'din alt tabel' : 'listă proprie', isMulti(fd) ? 'multiplă' : 'simplă', (choiceStyles(fd).find(([k]) => k === fd.choice.style)?.[1] || '').split(' (')[0].toLowerCase()),
    'Valori din alt tabel': () => yes(fd.lookup.strict && 'doar existente', fd.lookup.allowAdd && 'adăugare în sursă', fd.lookup.show?.length && `+${fd.lookup.show.length} asociate`),
    'Valorile listei': () => yes(`${fd.list.values.length} valori`, fd.list.allowNew && 'valori noi'),
    'Valori existente': () => (fd.suggest ? 'sugerează' : ''),
    'Valoare implicită (la înregistrare nouă)': () => (fd.def.mode !== 'none' ? (DEF_LABELS[fd.def.mode] || '').toLowerCase() : ''),
    'Validare': () => yes(fd.min !== '' && `min ${fd.min}`, fd.max !== '' && `max ${fd.max}`, fd.maxLength !== '' && `max. ${fd.maxLength} caractere`),
    'Afișare': () => yes(fd.showInList ? 'în listă' : 'ascuns în listă', +fd.listRow >= 1 && `rândul ${fd.listRow}`, fd.group && 'grupat', fd.tab && 'taburi', fd.listEdit && 'editabil în listă', fd.calc && 'calculator'),
    'Evidențiere cu culori': () => (fd.rules?.length ? `${fd.rules.length} ${fd.rules.length === 1 ? 'regulă' : 'reguli'}` + (fd.rulesRow ? ', pe înregistrare' : '') : ''),
    'Imagini': () => yes(+fd.images.max > 0 ? `max. ${fd.images.max}` : 'oricâte', (PDF_PRESETS.find(p => p[0] === fd.images.pdf.preset)?.[1] || '').split(' (')[0].replace(/ \d.*$/, '') + (fd.images.pdf.preset === 'custom' ? ` ${pdfSize(fd).w} × ${pdfSize(fd).h} mm` : '')),
    'Subtabel': () => (ctab ? yes(`${ctab.fields.length} câmpuri`, links.length && `${links.length} ${links.length === 1 ? 'legătură' : 'legături'}`) : ''),
    'Totaluri la finalul listei': () => yes(...Object.entries(fd.totals).filter(([, v]) => v).map(([k]) => ({ count: 'Count', sum: 'Sum', avg: 'AVG', min: 'Min', max: 'Max' })[k])),
  };
  const setAll = open => {
    for (const el of box.querySelectorAll('.sec')) {
      el.classList.toggle('closed', !open);
      el.querySelector('.sec-h')?.setAttribute('aria-expanded', String(open));
      setSecOpen(el.querySelector('h3').textContent, open);
    }
  };
  const txt = (obj, key, attrs = {}) => h('input', { type: 'text', value: obj[key] ?? '', ...attrs, oninput: e => { obj[key] = e.target.value; } });

  // Alegerea rândului; arată ce alte câmpuri sunt deja pe fiecare rând.
  function rowSelect(obj, rowKey, alignKey, counts) {
    const alignName = Object.fromEntries(ALIGNS);
    const others = t.fields.filter(f => f.id !== fd.id && counts(f) && +f[rowKey] >= 1);
    const opts = [h('option', { value: '', selected: !(+obj[rowKey] >= 1) }, 'Automat (rând separat, după cele numerotate)')];
    for (let r = 1; r <= MAX_ROWS; r++) {
      const on = others.filter(f => +f[rowKey] === r).map(f => `${f.name} – ${alignName[f[alignKey]] || 'Stânga'}`.toLowerCase());
      opts.push(h('option', { value: r, selected: +obj[rowKey] === r }, `Rândul ${r}` + (on.length ? `  (${on.join(', ')})` : '')));
    }
    return h('select', { onchange: e => { obj[rowKey] = e.target.value; } }, opts);
  }
  const segAlign = (obj, key) => h('div', { class: 'seg', role: 'group' }, ALIGNS.map(([k, l]) => h('button', {
    type: 'button', class: (obj[key] || 'left') === k ? 'on' : '', 'aria-pressed': String((obj[key] || 'left') === k),
    onclick: e => {
      obj[key] = k;
      for (const b of e.currentTarget.parentNode.children) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    },
  }, l)));

  // Dialogul unei reguli de evidențiere: condiție (după tipul câmpului), valori, culori.
  async function ruleDialog(f, existing) {
    const ops = ruleOps(f);
    let op = existing && ops.some(o => o[0] === existing.op) ? existing.op : ops[0][0];
    let bg = existing?.bg || DEFAULT_COLORS.bg, fg = existing?.fg || DEFAULT_COLORS.fg;
    let ca = null, cb = null;
    const box = h('div', { class: 'stack' });
    const draw2 = () => {
      const n = ops.find(o => o[0] === op)[2];
      const keep = existing && existing.op === op;
      const vf = ruleValueField(f, op);
      ca = n >= 1 ? buildInput(vf, keep ? existing.a : null, {}) : null;
      cb = n >= 2 ? buildInput(vf, keep ? existing.b : null, {}) : null;
      const preview = h('span', { class: 'swatch big', style: `background:${bg};color:${fg}` }, 'Exemplu 123');
      const color = (val, set) => h('input', { type: 'color', class: 'colorpick', value: val, oninput: e => { set(e.target.value); preview.style.background = bg; preview.style.color = fg; } });
      const noLimits = op === 'range' && (f.min === '' || f.min == null) && (f.max === '' || f.max == null);
      box.replaceChildren(h('div', { class: 'stack' },
        h('label', { class: 'flabel' }, 'Când valoarea'),
        h('select', { onchange: e => { op = e.target.value; draw2(); } }, ops.map(([k, l]) => h('option', { value: k, selected: k === op }, l))),
        noLimits ? h('p', { class: 'warnbox small' }, 'Câmpul nu are încă minim/maxim. Stabilește-le în secțiunea Validare.') : null,
        ca ? [h('label', { class: 'flabel' }, n === 2 ? 'De la' : 'Valoarea'), ca.el] : null,
        cb ? [h('label', { class: 'flabel' }, 'Până la'), cb.el] : null,
        h('div', { class: 'two' },
          fieldRow('Culoare fond', color(bg, v => { bg = v; })),
          fieldRow('Culoare text', color(fg, v => { fg = v; }))),
        h('div', { class: 'center' }, preview)));
    };
    draw2();
    let result = null;
    const ok = await modal({
      title: existing ? 'Modifică regula' : 'Regulă nouă', body: box,
      buttons: [
        { label: 'Renunță', value: false, cls: 'ghost' },
        {
          label: 'Salvează', value: true, cls: 'primary',
          check: () => {
            const a = ca ? ca.get() : { value: null }, b = cb ? cb.get() : { value: null };
            if (a.error || b.error) { toast(a.error || b.error, 'err'); return false; }
            if (ca && !cb && isEmpty(a.value)) { toast('Introdu valoarea', 'err'); return false; }
            if (cb && isEmpty(a.value) && isEmpty(b.value)) { toast('Introdu cel puțin o limită', 'err'); return false; }
            result = { op, a: a.value ?? null, b: b.value ?? null, bg, fg };
            return true;
          },
        },
      ],
    });
    return ok ? result : null;
  }

  // plain: tipul ales din lista principală (câmpul nu mai e Alegere); altfel tipul valorii unui câmp Alegere
  function changeType(nt, plain = false) {
    if (nt === 'subtable') { fd.listLabel = true; fd.group = false; fd.tab = false; fd.showInList = false; }
    // „Alegere”: câmp de alegere cu tipul valorii păstrat (sau Text, dacă tipul curent nu are liste)
    if (nt === 'choice') {
      if (!can.list(fd.type)) { fd.choice.on = false; changeType('text'); }
      fd.choice.on = true;
      if (!fd.list.on && !fd.lookup.on) fd.list.on = true;
      fd.suggest = false;
      draw();
      return;
    }
    if (fd.choice.on && (plain || !can.list(nt))) { fd.choice.on = false; fd.list.on = false; fd.lookup.on = false; }
    fd.type = nt;
    if (!can.list(nt)) fd.list.on = false;
    if (!can.lookup(nt)) fd.lookup.on = false;
    if (['photo', 'signature'].includes(nt)) fd.group = false;
    fd.rules = []; // condițiile depind de tip
    if (nt !== 'text') fd.list.multi = false;
    if (!can.suggest(nt)) fd.suggest = false;
    if (!can.require(nt)) fd.required = false;
    if (!can.readOnly(nt)) fd.readOnly = false;
    if (!can.unique(nt)) fd.unique = false;
    fd.def = { mode: defModes(nt).includes(fd.def.mode) ? fd.def.mode : 'none', value: null };
    if (fd.def.mode === 'fixed') fd.def.mode = 'none';
    if (!can.sumavg(nt)) { fd.totals.sum = false; fd.totals.avg = false; }
    if (!can.minmaxTotal(nt)) { fd.totals.min = false; fd.totals.max = false; }
    fd.min = fd.max = '';
    draw();
  }

  // Grupa „Subtabel”: tabelul intern are designul lui; aici se aleg coloanele subformularului și legăturile.
  function subSection() {
    if (!ctab) {
      return sec('Subtabel', h('p', { class: 'muted small' },
        'Subtabelul este un tabel intern, legat de fiecare înregistrare a acestui tabel (ex. liniile unei facturi). '
        + 'Se creează la salvarea câmpului; apoi îi adaugi câmpurile din „Designul subtabelului”.'));
    }
    const MEDIA_T = ['photo', 'signature', 'password', 'subtable'];
    const cols = ctab.fields.filter(x => !MEDIA_T.includes(x.type));
    const colBox = cols.length ? h('div', { class: 'checks' }, cols.map(c => h('label', { class: 'checkrow' },
      switchEl(fd.sub.cols.includes(c.id), v => {
        fd.sub.cols = v ? ctab.fields.map(x => x.id).filter(id => id === c.id || fd.sub.cols.includes(id)) : fd.sub.cols.filter(id => id !== c.id);
      }), h('span', {}, c.name)))) : null;
    // legături: câmpul master se copiază în câmpul subtabelului (la adăugare și când se schimbă în master)
    const mFields = t.fields.filter(x => x.id !== fd.id && !MEDIA_T.includes(x.type));
    const cFields = ctab.fields.filter(x => !MEDIA_T.includes(x.type) && !['formula', 'autonumber'].includes(x.type));
    const linkBox = h('div', { class: 'vals' }, links.map((L, i) => h('div', { class: 'valrow linkrow' },
      h('select', { onchange: e => { L.pf = e.target.value; } }, h('option', { value: '' }, 'Câmp master…'),
        mFields.map(x => h('option', { value: x.id, selected: x.id === L.pf }, x.name))),
      h('span', { class: 'muted' }, '→'),
      h('select', { onchange: e => { L.cf = e.target.value; } }, h('option', { value: '' }, 'Câmp subtabel…'),
        cFields.filter(x => x.id === L.cf || !links.some(o => o !== L && o.cf === x.id)).map(x => h('option', { value: x.id, selected: x.id === L.cf }, x.name))),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Șterge legătura', onclick: () => { links.splice(i, 1); draw(); } }, icon('x')))));
    return sec('Subtabel',
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => go(`#/t/${ctab.id}/design`) }, icon('design'),
        `Designul subtabelului (${ctab.fields.length} câmpuri)`),
      h('label', { class: 'flabel' }, 'Coloanele din subformular'),
      colBox || h('p', { class: 'muted small' }, 'Subtabelul nu are încă câmpuri.'),
      h('p', { class: 'muted small' }, 'Fără nicio alegere se arată primele câmpuri vizibile în listă ale subtabelului.'),
      h('label', { class: 'flabel' }, 'Legături (master → subtabel)'),
      { help: 'Fiecare înregistrare din subtabel ține minte înregistrarea master. În plus, valorile câmpurilor de mai jos se copiază din master și nu se pot modifica în subtabel; când se schimbă în master, se actualizează și în subtabel.' },
      links.length ? linkBox : null,
      cFields.length && mFields.length ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { links.push({ pf: '', cf: '' }); draw(); } }, icon('plus'), 'Adaugă legătură') : null);
  }

  function draw() {
    const T = fd.type;
    const ET = ftype(fd); // pentru formule: tipul rezultatului (număr / text / dată / Da-Nu)
    const out = [];

    // --- General
    const CH = isChoice(fd);
    const typeSel = h('select', { onchange: e => changeType(e.target.value, true) },
      h('optgroup', { label: 'Alegere' }, h('option', { value: 'choice', selected: CH }, 'Alegere (din listă sau din alt tabel)')),
      GROUPS.map(g => h('optgroup', { label: g },
        // Subtabel: doar la un câmp nou (tabelul intern se creează la salvare); un subtabel nu-și schimbă tipul
        Object.entries(TYPES).filter(([k, v]) => v.grp === g && (k !== 'subtable' || isNewF || T === 'subtable'))
          .map(([k, v]) => h('option', { value: k, selected: !CH && k === T }, v.label)))));
    if (T === 'subtable' && !isNewF) typeSel.disabled = true;
    out.push(sec('General',
      fieldRow('Nume', txt(fd, 'name', { placeholder: 'ex. Preț', maxlength: 60 })),
      fieldRow('Tip', typeSel),
      fieldRow('Text ajutător', txt(fd, 'hint', { placeholder: 'Opțional – apare sub câmp' }))));

    // --- Subtabel: designul tabelului intern, coloanele din subformular, legăturile
    if (T === 'subtable') out.push(subSection());

    // --- Formulă (câmp calculat)
    if (T === 'formula') out.push(sec('Formulă', formulaEditor(t, fd, cache.records, draw)));

    // --- Reguli
    const rules = [];
    if (can.require(T)) rules.push(swRow('Necesar (nu se poate trece mai departe fără el)', fd, 'required'));
    if (can.readOnly(T)) rules.push(swRow('Doar citire după salvare', fd, 'readOnly'));
    if (can.unique(T) && !fd.list.multi) rules.push(swRow('Valoare unică (fără duplicate)', fd, 'unique'));
    if (rules.length) out.push(sec('Reguli', ...rules));

    // --- Alegere: sursa, tipul valorii, selecția, afișarea
    const L = fd.lookup;
    if (CH) {
      const C = fd.choice;
      const setSrc = v => { fd.list.on = v === 'list'; L.on = v === 'table'; fixStyle(); draw(); };
      const fixStyle = () => { if (!choiceStyles(fd).some(([k]) => k === C.style)) C.style = 'dropdown'; };
      const listTypes = Object.keys(TYPES).filter(k => can.list(k));
      out.push(sec('Alegere',
        fieldRow('Valorile se iau din', h('select', { onchange: e => setSrc(e.target.value) },
          h('option', { value: 'list', selected: fd.list.on }, 'Lista proprie a câmpului'),
          h('option', { value: 'table', selected: L.on }, 'Un câmp din alt tabel (din orice colecție)'))),
        fieldRow('Tipul valorii', h('select', { onchange: e => changeType(e.target.value) },
          listTypes.map(k => h('option', { value: k, selected: k === T }, TYPES[k].label)))),
        T === 'text' ? fieldRow('Selecție', h('select', {
          onchange: e => { fd.list.multi = e.target.value === 'multi'; if (fd.list.multi) fd.unique = false; fixStyle(); draw(); },
        }, h('option', { value: 'single', selected: !fd.list.multi }, 'Simplă (o singură valoare)'),
        h('option', { value: 'multi', selected: fd.list.multi }, 'Multiplă (mai multe valori)'))) : null,
        fieldRow('Afișare la completare', h('select', { onchange: e => { C.style = e.target.value; draw(); } },
          choiceStyles(fd).map(([k, l]) => h('option', { value: k, selected: k === C.style }, l)))),
        fieldRow('Orientare (în formular și în listă)', h('div', { class: 'seg' }, [['h', 'Orizontal – una după alta'], ['v', 'Vertical – una sub alta']].map(([k, l]) =>
          h('button', { type: 'button', class: C.orient === k ? 'on' : '', 'aria-pressed': String(C.orient === k), onclick: () => { C.orient = k; draw(); } }, l))))));
    }

    // --- Valori din alt tabel (sursa câmpului Alegere)
    if (CH && L.on) {
      const s = sec('Valori din alt tabel');
      if (L.on && !otherTabs.length) {
        s.append(h('p', { class: 'muted small' }, 'Nu există alt tabel. Creează întâi tabelul cu valorile (ex. „Persoane”) și completează-l.'));
      } else if (L.on) {
        const src = otherTabs.find(x => x.id === L.tid);
        const srcFields = src ? src.fields.filter(x => !['photo', 'signature'].includes(x.type)) : [];
        if (src && !srcFields.some(x => x.id === L.fid)) L.fid = (srcFields.find(x => x.type === 'text') || srcFields[0])?.id || '';
        const srcField = srcFields.find(x => x.id === L.fid);
        s.append(...[
          fieldRow('Tabelul', tableSelect(all, src ? L.tid : '', t.colectieId, v => { L.tid = v; L.fid = ''; L.show = []; L.names = null; draw(); }, t.id)),
          src ? fieldRow('Câmpul', srcFields.length
            ? h('select', { onchange: e => { L.fid = e.target.value; draw(); } },
              srcFields.map(x => h('option', { value: x.id, selected: x.id === L.fid }, `${x.name} (${TYPES[x.type].label})`)))
            : h('p', { class: 'muted small' }, 'Tabelul ales nu are câmpuri potrivite.')) : null,
          swRow('Permite doar valori care există în tabelul ales', L, 'strict'),
          srcField && !['autonumber', 'formula'].includes(srcField.type)
            ? swRow(`Permite adăugarea unei valori noi în „${src.name}” la completare (buton +)`, L, 'allowAdd') : null,
          src && srcField && srcFields.length > 1 ? fieldRow('Afișează în listă și (valori asociate)', h('div', { class: 'fieldpick' },
            srcFields.filter(x => x.id !== L.fid).map(x => {
              const on = (L.show || []).includes(x.id);
              L.showPos = L.showPos || {};
              // poziția în card: fără rând = sub valoarea câmpului, text mai mic (ca înainte)
              const pos = on ? (L.showPos[x.id] = { listRow: '', listAlign: 'left', listLabel: true, ...(L.showPos[x.id] || {}) }) : null;
              return h('div', { class: 'relpick' },
                h('label', { class: 'pickrow' },
                  h('input', {
                    type: 'checkbox', class: 'cbox', checked: on,
                    onchange: e => {
                      const set = new Set(L.show || []);
                      if (e.target.checked) set.add(x.id); else set.delete(x.id);
                      L.show = srcFields.filter(y => set.has(y.id)).map(y => y.id);
                      draw();
                    },
                  }),
                  h('span', { class: 'grow' }, x.name)),
                pos ? h('div', { class: 'relpos' },
                  fieldRow('Rândul în card', rowSelect(pos, 'listRow', 'listAlign', f => f.showInList)),
                  fieldRow('Poziția pe rând', segAlign(pos, 'listAlign')),
                  swRow('Arată numele lângă valoare', pos, 'listLabel')) : null);
            }))) : null,
          src && srcField && srcFields.length > 1 ? h('p', { class: 'muted small' }, 'Valorile bifate se iau din înregistrarea din „' + src.name + '” cu aceeași valoare. Fără rând ales apar sub câmp, cu text mai mic; cu rând ales se așază în card ca orice câmp (tot mai discret). La partajare, tipărire și PDF le poți alege din „Alege câmpurile…”.') : null,
          src && srcField ? h('p', { class: 'muted small' }, `Valorile se iau din „${tableLabel(src, t.colectieId, all)} › ${srcField.name}”. Valoarea aleasă se copiază în câmp.`) : null].filter(Boolean));
      }
      out.push(s);
    }

    // --- Valorile listei (sursa câmpului Alegere)
    if (CH && fd.list.on) {
      const s = sec('Valorile listei');
      if (fd.list.on) {
        const vals = h('div', { class: 'vals' });
        const C = fd.choice;
        const cats = h('div', { class: 'chips catlist' });
        const swap = (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; };
        const drawVals = () => {
          vals.replaceChildren(...fd.list.values.map((v, i) => h('div', { class: 'valrow' },
            h('button', {
              type: 'button', class: 'valclr' + (vcol[i] ? '' : ' none'), style: vcol[i] ? `--pc: ${vcol[i]}` : null,
              'aria-label': `Culoarea valorii „${v}”`, title: 'Culoarea valorii',
              onclick: async () => { const c = await pickValueColor(v, vcol[i]); if (c !== undefined) { vcol[i] = c; drawVals(); } },
            }),
            h('input', { type: 'text', value: v, oninput: e => { fd.list.values[i] = e.target.value; } }),
            C.cats.length ? h('select', { class: 'valcat', 'aria-label': 'Categoria', onchange: e => { vcat[i] = e.target.value; } },
              h('option', { value: '', selected: !vcat[i] }, '—'),
              C.cats.map(c => h('option', { value: c, selected: vcat[i] === c }, c))) : null,
            h('button', {
              type: 'button', class: 'icon-btn', 'aria-label': 'Mută sus',
              onclick: () => { if (i > 0) { swap(fd.list.values, i - 1, i); swap(vcat, i - 1, i); swap(vcol, i - 1, i); drawVals(); } },
            }, icon('up')),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Șterge', onclick: () => { fd.list.values.splice(i, 1); vcat.splice(i, 1); vcol.splice(i, 1); drawVals(); } }, icon('x')))));
          if (!fd.list.values.length) vals.append(h('p', { class: 'muted small' }, 'Nicio valoare încă.'));
          // categoriile: atingere = redenumire, ‹ = mută înainte, × = șterge (valorile ei rămân fără categorie)
          cats.replaceChildren(...C.cats.map((c, i) => h('span', { class: 'chip' },
            i > 0 ? h('button', { type: 'button', class: 'chip-x', 'aria-label': `Mută „${c}” înainte`, onclick: () => { swap(C.cats, i - 1, i); drawVals(); } }, '‹') : null,
            h('button', {
              type: 'button', class: 'chip-t', 'aria-label': `Redenumește „${c}”`,
              onclick: async () => {
                const n = (await promptBox('Redenumește categoria', c))?.trim();
                if (!n || n === c) return;
                if (C.cats.includes(n)) return toast('Categoria există deja');
                C.cats[i] = n;
                vcat = vcat.map(x => (x === c ? n : x));
                drawVals();
              },
            }, c),
            h('button', { type: 'button', class: 'chip-x', 'aria-label': `Șterge categoria „${c}”`, onclick: () => { C.cats.splice(i, 1); vcat = vcat.map(x => (x === c ? '' : x)); drawVals(); } }, icon('x')))),
          h('button', {
            type: 'button', class: 'btn ghost sm',
            onclick: async () => {
              const n = (await promptBox('Categorie nouă', '', { placeholder: 'ex. Fructe' }))?.trim();
              if (!n) return;
              if (C.cats.includes(n)) return toast('Categoria există deja');
              C.cats.push(n);
              drawVals();
            },
          }, icon('plus'), 'Categorie'));
        };
        drawVals();
        const add = h('input', { type: 'text', placeholder: 'Valoare nouă', enterkeyhint: 'done' });
        const addIt = () => {
          const v = add.value.trim();
          if (!v) return;
          if (fd.list.values.some(x => norm(x) === norm(v))) return toast('Valoarea există deja');
          const p = parseValue({ ...fd, list: { on: false } }, v);
          if (p.error) return toast(p.error, 'err');
          fd.list.values.push(v);
          vcat.push('');
          vcol.push('');
          add.value = '';
          drawVals();
          add.focus();
        };
        add.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addIt(); } });
        const fromData = () => {
          const found = new Set(fd.list.values.map(norm));
          let n = 0;
          for (const r of cache.records) {
            const v = r.data[fd.id];
            for (const x of Array.isArray(v) ? v : [v]) {
              if (isEmpty(x)) continue;
              const s2 = toRaw(fd, x);
              if (!found.has(norm(s2))) { found.add(norm(s2)); fd.list.values.push(s2); vcat.push(''); vcol.push(''); n++; }
            }
          }
          drawVals();
          toast(n ? `Au fost adăugate ${n} valori` : 'Nu s-au găsit valori noi');
        };
        const sortVals = () => {
          const pairs = fd.list.values.map((v, i) => [v, vcat[i], vcol[i]]).sort((a, b) => a[0].localeCompare(b[0], 'ro', { numeric: true }));
          fd.list.values = pairs.map(p => p[0]);
          vcat = pairs.map(p => p[1]);
          vcol = pairs.map(p => p[2]);
          drawVals();
        };
        s.append(
          h('div', { class: 'muted small' }, 'Categorii (opțional – valorile apar grupate sub subtitluri):'),
          cats,
          h('div', { class: 'muted small' }, 'Valorile listei:'),
          vals,
          h('div', { class: 'addrow' }, add, h('button', { type: 'button', class: 'btn', onclick: addIt }, icon('plus'))),
          h('div', { class: 'btnrow' },
            isNewF ? null : h('button', { type: 'button', class: 'btn ghost sm', onclick: fromData }, 'Preia valorile din date'),
            h('button', { type: 'button', class: 'btn ghost sm', onclick: sortVals }, 'Sortează A–Z')),
          swRow('Permite adăugarea de valori noi la completare', fd.list, 'allowNew'));
      }
      out.push(s);
    }

    // --- Sugestii
    if (can.suggest(T) && !CH) {
      out.push(sec('Valori existente', swRow('La completare, sugerează valorile deja introduse', fd, 'suggest')));
    }

    // --- Valoare implicită
    const modes = defModes(T);
    defCtl = null;
    if (modes.length > 1) {
      const s = sec('Valoare implicită (la înregistrare nouă)',
        h('select', { onchange: e => { fd.def.mode = e.target.value; draw(); } },
          modes.map(m => h('option', { value: m, selected: fd.def.mode === m }, T === 'gps' && m === 'now' ? 'Locația curentă' : DEF_LABELS[m]))));
      if (fd.def.mode === 'fixed') {
        const df = { ...fd, required: false, readOnly: false, def: { mode: 'none' } };
        defCtl = buildInput(df, fd.def.value, {
          onChange: () => { const r = defCtl.get(); if (!r.error) fd.def.value = r.value; },
          onListAdd: (ff, raw, cat) => { fd.list.values.push(raw); vcat.push(cat || ''); vcol.push(''); setTimeout(draw, 300); },
        });
        s.append(defCtl.el);
      }
      if (fd.def.mode === 'previous') s.append(h('p', { class: 'muted small' }, 'Câmpul se completează cu valoarea din ultima înregistrare adăugată.'));
      out.push(s);
    }

    // --- Validare
    const val = [];
    if (can.minmax(T)) {
      const typ = { date: 'date', time: 'time', datetime: 'datetime-local' }[T] || 'text';
      const mm = key => h('input', { type: typ, inputmode: typ === 'text' ? 'decimal' : null, value: fd[key] ?? '', oninput: e => { fd[key] = e.target.value; } });
      val.push(h('div', { class: 'two' }, fieldRow('Minim', mm('min')), fieldRow('Maxim', mm('max'))));
    }
    if (can.maxLength(T)) val.push(fieldRow('Lungime maximă (caractere)', txt(fd, 'maxLength', { inputmode: 'numeric' })));
    if (val.length) out.push(sec('Validare', ...val));

    // --- Imagini: câte se pot adăuga și mărimea lor în PDF
    if (T === 'photo') {
      const I = fd.images, P = I.pdf;
      const custom = P.preset === 'custom';
      const num = (obj, key, attrs = {}) => h('input', { type: 'text', inputmode: 'numeric', value: obj[key] ?? '', ...attrs, oninput: e => { obj[key] = e.target.value.replace(/[^\d]/g, ''); } });
      out.push(sec('Imagini',
        fieldRow('Număr maxim de imagini (gol sau 0 = oricâte)', num(I, 'max', { placeholder: 'oricâte' })),
        fieldRow('Mărimea în PDF', h('select', {
          onchange: e => { P.preset = e.target.value; if (P.preset === 'custom') { const z = pdfSize({ images: { pdf: { preset: 'small' } } }); P.w = P.w || z.w; P.h = P.h || z.h; } draw(); },
        }, PDF_PRESETS.map(([k, l]) => h('option', { value: k, selected: P.preset === k }, l)))),
        custom ? h('div', { class: 'two' }, fieldRow('Lățime (mm)', num(P, 'w')), fieldRow('Înălțime (mm)', num(P, 'h'))) : null,
        fieldRow('Potrivire în chenar', h('select', { onchange: e => { P.fit = e.target.value; } },
          h('option', { value: 'contain', selected: P.fit !== 'cover' }, 'Încadrată (toată imaginea, fără tăiere)'),
          h('option', { value: 'cover', selected: P.fit === 'cover' }, 'Decupată (umple tot chenarul)'))),
        fieldRow('Imagini pe rând în PDF (gol = câte încap)', num(P, 'perRow', { placeholder: 'câte încap' })),
        { help: 'A4 are 210 × 297 mm; cu marginile, lățimea utilă e de aproximativ 186 mm în portret și 273 mm în vedere (landscape).' }));
    }

    // --- Afișare
    const disp = [swRow('Vizibil în listă', fd, 'showInList', draw)];
    if (T === 'bool') {
      disp.unshift(fieldRow('Afișare Da/Nu (în listă și formular)', h('select', { onchange: e => { fd.boolStyle = e.target.value; draw(); } },
        h('option', { value: 'switch', selected: fd.boolStyle !== 'checkbox' }, 'Comutator (listă: text Da / Nu)'),
        h('option', { value: 'checkbox', selected: fd.boolStyle === 'checkbox' }, 'Casetă de bifare ☑'))));
    }
    if (fd.showInList && !['photo', 'signature'].includes(T)) {
      disp.push(
        fieldRow('Rândul în cardul listei', rowSelect(fd, 'listRow', 'listAlign', f => f.showInList && !['photo', 'signature'].includes(f.type))),
        fieldRow('Poziția pe rând', segAlign(fd, 'listAlign')),
        swRow('Arată numele câmpului lângă valoare', fd, 'listLabel'),
        can.listEdit(T) ? swRow('Editabil în listă (atingerea valorii o modifică)', fd, 'listEdit') : null,
        can.listEdit(T) && fd.listEdit && T === 'bool' && fd.boolStyle === 'checkbox'
          ? h('p', { class: 'muted small' }, 'Bifa se schimbă direct la atingere.')
          : null,
        { help: 'Pe un rând pot sta 3 valori: stânga, centru, dreapta. Dacă o poziție lipsește, celelalte împart lățimea în mod egal. Primul rând apare îngroșat.' });
    }
    if (can.decimals(ET)) {
      disp.push(fieldRow('Zecimale', h('select', { onchange: e => { fd.decimals = e.target.value; } },
        ['', '0', '1', '2', '3', '4'].map(d => h('option', { value: d, selected: String(fd.decimals) === d }, d === '' ? 'Automat' : d)))));
    }
    if (can.calc(T)) disp.push(swRow('Calculator lângă câmp (iconița deschide un calculator, iar rezultatul se pune în câmp)', fd, 'calc'));
    if (can.affix(ET)) disp.push(h('div', { class: 'two' }, fieldRow('Prefix', txt(fd, 'prefix')), fieldRow('Sufix', txt(fd, 'suffix', { placeholder: 'ex. kg' }))));
    if (T === 'currency') disp.push(fieldRow('Monedă', txt(fd, 'currency', { placeholder: 'lei' })));
    if (!['photo', 'signature', 'password', 'subtable'].includes(T)) {
      const other = t.fields.find(f => f.group && f.id !== fd.id);
      disp.push(swRow('Grupat (în listă: subtitlu pentru fiecare valoare, cu buton +)', fd, 'group', draw),
        fd.group && other ? h('p', { class: 'muted small' }, `Gruparea după „${other.name}” se va înlocui cu aceasta (un singur câmp grupat pe tabel).`) : null);
      // taburi: o filă pentru fiecare valoare a câmpului (un singur câmp pe tabel)
      const otherTab = t.fields.find(f => f.tab && f.id !== fd.id);
      disp.push(swRow('Afișare ca taburi (în listă: o filă pentru fiecare valoare)', fd, 'tab', draw),
        fd.tab && otherTab ? h('p', { class: 'muted small' }, `Taburile după „${otherTab.name}” se vor înlocui cu acestea (un singur câmp cu taburi pe tabel).`) : null);
    }
    out.push(sec('Afișare', ...disp));

    // --- Evidențiere cu culori
    const rulesBox = h('div', { class: 'vals' });
    fd.rules = fd.rules || [];
    fd.rules.forEach((r, i) => rulesBox.append(h('div', { class: 'valrow rulerow' },
      h('span', { class: 'swatch', style: `background:${r.bg};color:${r.fg}` }, 'Aa'),
      h('button', { type: 'button', class: 'grow rulelabel', onclick: async () => { const nr = await ruleDialog(fd, r); if (nr) { fd.rules[i] = nr; draw(); } } }, ruleLabel(fd, r)),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': 'Mută sus',
        onclick: () => { if (i > 0) { [fd.rules[i - 1], fd.rules[i]] = [fd.rules[i], fd.rules[i - 1]]; draw(); } },
      }, icon('up')),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Șterge regula', onclick: () => { fd.rules.splice(i, 1); draw(); } }, icon('x')))));
    out.push(sec('Evidențiere cu culori',
      { help: 'Fondul și textul valorii se colorează în listă și în formular când este îndeplinită o condiție. Dacă sunt mai multe reguli, se aplică prima îndeplinită.' },
      fd.rules.length ? rulesBox : null,
      h('button', { type: 'button', class: 'btn ghost sm', onclick: async () => { const nr = await ruleDialog(fd); if (nr) { fd.rules.push(nr); draw(); } } }, icon('plus'), 'Adaugă regulă'),
      // culoarea se aplică întregii înregistrări (card, PDF, formular) – un singur câmp pe tabel
      fd.rules.length ? swRow('Se aplică înregistrării (tot rândul primește culoarea)', fd, 'rulesRow', draw) : null,
      fd.rules.length && fd.rulesRow && t.fields.some(f => f.rulesRow && f.id !== fd.id)
        ? h('p', { class: 'muted small' }, `Culoarea pe înregistrare de la „${t.fields.find(f => f.rulesRow && f.id !== fd.id).name}” se va înlocui cu aceasta (un singur câmp pe tabel).`) : null));

    if (T === 'autonumber') {
      out.push(sec('Auto-număr', h('p', { class: 'muted small' }, 'Fiecare înregistrare nouă primește automat următorul număr (1, 2, 3…).'), { help: 'Înregistrările existente vor fi numerotate în ordinea adăugării.' }));
    }

    // --- Totaluri
    const tot = [['count', 'Count (nr. valori)']];
    if (can.sumavg(ET)) tot.push(['sum', 'Sum (sumă)'], ['avg', 'AVG (medie)']);
    if (can.minmaxTotal(ET)) tot.push(['min', 'Min'], ['max', 'Max']);
    const anyTot = Object.values(fd.totals).some(Boolean);
    out.push(sec('Totaluri la finalul listei',
      h('div', { class: 'checks' }, tot.map(([k, l]) => h('label', { class: 'checkrow' },
        switchEl(fd.totals[k], v => { fd.totals[k] = v; if (Object.values(fd.totals).some(Boolean) !== anyTot) draw(); }), h('span', {}, l)))),
      T === 'bool' ? h('p', { class: 'muted small' }, 'Pentru Da/Nu, Count numără valorile „Da”.') : null,
      anyTot ? fieldRow('Poziția în subsol', segAlign(fd, 'totAlign')) : null,
      anyTot ? swRow('Rând nou (începe obligatoriu un rând nou)', fd, 'totNewRow') : null,
      anyTot ? { help: 'Totalurile se așază în ordinea câmpurilor, până la 3 pe un rând (stânga, centru, dreapta). '
        + 'Fără „Rând nou”, un total trece singur pe rândul următor doar dacă poziția lui e deja ocupată sau vine înaintea uneia folosite.' } : null));

    // --- Ștergere
    if (!isNewF) {
      out.push(h('div', { class: 'danger-zone' },
        h('button', { type: 'button', class: 'btn danger ghost block', onclick: removeField }, icon('trash'), 'Șterge câmpul')));
    }
    box.replaceChildren(h('div', { class: 'sec-tools' },
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => setAll(true) }, 'Desfă tot'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => setAll(false) }, 'Strânge tot')), ...out);
  }

  let saving = false;
  async function save() {
    if (saving || done) return; // o a doua atingere în timpul salvării nu salvează de două ori
    saving = true;
    try { await saveNow(); } catch (e) { console.error(e); toast('Câmpul nu s-a putut salva: ' + (e.message || e), 'err'); } finally { saving = false; }
  }
  async function saveNow() {
    const name = (fd.name || '').trim();
    if (!name) return toast('Introdu numele câmpului', 'err');
    if (/[[\]]/.test(name)) return toast('Numele nu poate conține [ sau ]', 'err');
    if (t.fields.some(f => f.id !== fd.id && norm(f.name) === norm(name))) return toast('Există deja un câmp cu acest nume', 'err');
    fd.name = name;
    fd.hint = (fd.hint || '').trim();

    if (fd.def.mode === 'fixed' && defCtl) {
      const r = defCtl.get();
      if (r.error) return toast('Valoare implicită: ' + r.error, 'err');
      fd.def.value = r.value;
    }
    // câmpul Alegere: sursa e fie lista proprie, fie alt tabel; celelalte câmpuri nu au nici una
    if (!isChoice(fd)) { fd.choice.on = false; fd.list.on = false; fd.lookup.on = false; fd.list.multi = false; }
    else if (!choiceStyles(fd).some(([k]) => k === fd.choice.style)) fd.choice.style = 'dropdown';
    fd.lookup.combo = fd.choice.style !== 'search'; // valori din alt tabel: săgeată cu toate valorile sau doar căutare
    if (fd.lookup.on && can.lookup(fd.type)) {
      if (!fd.lookup.tid || !otherTabs.some(x => x.id === fd.lookup.tid)) return toast('Alege tabelul din care se iau valorile', 'err');
      if (!fd.lookup.fid) return toast('Alege câmpul din care se iau valorile', 'err');
      await fillRefNames(fd.lookup, all); // colecția și numele, pentru regăsirea sursei după deschiderea din fișier
      fd.list.on = false;
      fd.suggest = false;
    } else fd.lookup.on = false;
    if (fd.list.on) {
      const seen = new Set();
      const pairs = fd.list.values.map((v, i) => [String(v).trim(), vcat[i] || '', vcol[i] || '']).filter(([v]) => v && !seen.has(norm(v)) && seen.add(norm(v)));
      fd.list.values = pairs.map(p => p[0]);
      fd.choice.catOf = Object.fromEntries(pairs.filter(([, c]) => c && fd.choice.cats.includes(c)).map(([v, c]) => [norm(v), c]));
      fd.choice.colorOf = Object.fromEntries(pairs.filter(p => p[2]).map(p => [norm(p[0]), p[2]]));
      const base = { ...fd, list: { on: false } };
      for (const v of fd.list.values) {
        if (parseValue(base, v).error) return toast(`Valoare invalidă în listă: „${v}”`, 'err');
      }
    }
    for (const k of ['min', 'max']) {
      if (fd[k] !== '' && fd[k] != null && can.minmax(fd.type) && parseValue({ ...fd, list: { on: false } }, String(fd[k])).error) {
        return toast(`Valoarea ${k === 'min' ? 'minimă' : 'maximă'} este invalidă`, 'err');
      }
    }
    if (fd.maxLength !== '' && !(+fd.maxLength > 0)) return toast('Lungimea maximă trebuie să fie un număr pozitiv', 'err');
    if (fd.type === 'formula') {
      if (!fd.formula.trim()) return toast('Scrie formula', 'err');
      const tt = { ...t, fields: isNewF ? [...t.fields, fd] : t.fields.map(f => (f.id === fd.id ? fd : f)) };
      const bad = checkFormula(tt, fd, fd.formula);
      if (bad) return toast('Formulă: ' + bad.message, 'err');
      if (!can.sumavg(ftype(fd))) { fd.totals.sum = false; fd.totals.avg = false; }
      if (!can.minmaxTotal(ftype(fd))) { fd.totals.min = false; fd.totals.max = false; }
    }

    // Conversia valorilor existente la schimbarea tipului sau a selecției multiple
    const recs = cache.records;
    const changed = new Set();
    const typeChanged = orig && orig.type !== fd.type;
    const multiChanged = orig && !!orig.list?.multi !== !!fd.list.multi;
    if (orig && (typeChanged || multiChanged) && recs.length) {
      const conv = [];
      let lost = 0;
      for (const r of recs) {
        const v = r.data[fd.id];
        if (isEmpty(v)) continue;
        let nv = null;
        if (fd.type === 'autonumber') nv = null;
        else if (fd.type === 'formula') { nv = null; lost++; }
        else if (fd.list.multi) nv = Array.isArray(v) ? v.map(String) : toRaw(orig, v).split(/\s*[,;]\s*/).filter(Boolean);
        else {
          const p = parseValue({ ...fd, list: { on: false } }, Array.isArray(v) ? v.join(', ') : toRaw(orig, v));
          nv = p.error ? null : p.value;
          if (nv == null) lost++;
        }
        conv.push([r, nv]);
      }
      if (lost && !(await confirmBox(`${lost} valori existente nu pot fi convertite în tipul „${TYPES[fd.type].label}” și vor fi șterse. Continui?`, 'Continuă', true))) return;
      for (const [r, nv] of conv) {
        if (isEmpty(nv)) delete r.data[fd.id]; else r.data[fd.id] = nv;
        changed.add(r);
      }
    }
    // Auto-număr nou: numerotează înregistrările existente
    if (fd.type === 'autonumber' && (isNewF || typeChanged)) {
      const sorted = recs.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0));
      sorted.forEach((r, i) => { r.data[fd.id] = i + 1; changed.add(r); });
      t.autoNext[fd.id] = sorted.length + 1;
    }
    // Redenumire: actualizează formulele care foloseau vechiul nume
    if (orig && orig.name !== name) {
      const re = new RegExp('\\[\\s*' + orig.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\]', 'gi');
      for (const f of t.fields) if (f.type === 'formula' && f.id !== fd.id) f.formula = f.formula.replace(re, `[${name}]`);
    }

    // subtabel: tabelul intern (nou la creare; același nume ca al câmpului; legăturile)
    let linksChanged = false;
    if (fd.type === 'subtable') {
      fd.group = false; fd.tab = false;
      if (!ctab) await createSubtable(t, fd);
      else {
        const good = links.filter(L => L.pf && L.cf && t.fields.some(x => x.id === L.pf) && ctab.fields.some(x => x.id === L.cf));
        linksChanged = JSON.stringify(good) !== JSON.stringify(ctab.link || []);
        ctab.link = good;
        if (orig && orig.name !== name) {
          const others = (await db.listTabele(t.colectieId)).filter(x => x.id !== ctab.id);
          if (!others.some(x => norm(x.name) === norm(name))) ctab.name = name;
        }
        await db.saveTabel(ctab);
      }
    }
    if (isNewF) t.fields.push(fd);
    else t.fields[t.fields.findIndex(f => f.id === fd.id)] = fd;
    // un singur câmp grupat pe tabel
    if (fd.group) t.fields.forEach(f => { if (f.id !== fd.id) f.group = false; });
    if (['photo', 'signature', 'password'].includes(fd.type)) fd.tab = false;
    if (fd.tab) t.fields.forEach(f => { if (f.id !== fd.id) f.tab = false; });
    if (!fd.rules?.length) fd.rulesRow = false;
    if (fd.rulesRow) t.fields.forEach(f => { if (f.id !== fd.id) f.rulesRow = false; });
    await db.saveTabel(t);
    done = true; // câmpul e salvat: ieșirea nu mai cere confirmare, orice ar urma
    try {
      if (changed.size) await db.saveInregMany([...changed]);
      // legături noi / schimbate: înregistrările existente din subtabel primesc valorile din master
      if (linksChanged) { let n = 0; for (const r of cache.records) n += await syncLinks(t, r); if (n) toast(`${n} înregistrări din subtabel actualizate`); }
      toast('Câmp salvat');
    } catch (e) {
      console.error(e);
      toast('Câmpul s-a salvat, dar înregistrările nu s-au putut actualiza: ' + (e.message || e), 'err');
    }
    if (fd.type === 'subtable' && !ctab) { replace(`#/t/${fd.sub.tid}/design`); return; } // câmpurile subtabelului nou
    const here = location.hash;
    goBack(`#/t/${tid}/design`);
    // dacă istoricul nu duce înapoi (ex. aplicația deschisă direct pe câmp), se trece la lista câmpurilor
    setTimeout(() => { if (location.hash === here) replace(`#/t/${tid}/design`); }, 600);
  }

  async function removeField() {
    if (orig.type === 'subtable') {
      const n = ctab ? await db.countInreg(ctab.id) : 0;
      if (!(await confirmBox(`Ștergi subtabelul „${orig.name}”${n ? ` cu ${n} ${n === 1 ? 'înregistrare' : 'înregistrări'}` : ''}? Operația nu poate fi anulată.`, 'Șterge', true))) return;
      if (ctab) await db.deleteTabel(ctab.id);
    } else if (!(await confirmBox(`Ștergi câmpul „${orig.name}”? Valorile lui din toate înregistrările se pierd.`, 'Șterge', true))) return;
    t.fields = t.fields.filter(f => f.id !== orig.id);
    delete t.autoNext[orig.id];
    const changed = cache.records.filter(r => orig.id in r.data);
    changed.forEach(r => delete r.data[orig.id]);
    await db.saveTabel(t);
    if (changed.length) await db.saveInregMany(changed);
    done = true;
    toast('Câmpul a fost șters');
    goBack(`#/t/${tid}/design`);
  }

  draw();
}

export { show };

// Alegerea culorii unei valori a listei. -> culoarea, '' (fără culoare) sau undefined (renunță).
function pickValueColor(label, cur) {
  return modal({
    title: `Culoarea „${label}”`,
    body: close => h('div', { class: 'swatches' },
      VALUE_COLORS.map(([c, n]) => h('button', {
        type: 'button', class: 'swatch' + (c === cur ? ' on' : ''), style: `--pc: ${c}; --pi: ${inkOn(c)}`,
        'aria-label': n, title: n, onclick: () => close(c),
      }, c === cur ? icon('check') : null)),
      h('button', { type: 'button', class: 'btn ghost sm swatch-none', onclick: () => close('') }, 'Fără culoare')),
    buttons: [{ label: 'Renunță', value: undefined, cls: 'ghost' }],
  });
}
