// Import CSV -> tabel nou. Aplicația detectează tipul și proprietățile fiecărei coloane,
// utilizatorul le verifică/corectează, apoi se creează tabelul și se încarcă valorile.
import * as db from './db.js';
import { h, icon, toast, pickFile, alertBox, confirmBox, switchEl, emptyState, modal } from './ui.js';
import { go, goBack } from './nav.js';
import { invalidate } from './state.js';
import { TYPES, GROUPS, newField, parseValue, isEmpty, can, show, isMulti } from './fields.js';
import { norm, uid, parseNum, uniqueName } from './format.js';

// ---- Citire fișier (UTF-8, cu fallback pe Windows-1250 pentru fișiere salvate din Excel)
export async function readCsvFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) {
    try { text = new TextDecoder('windows-1250').decode(buf); } catch { /* rămâne UTF-8 */ }
  }
  return text.replace(/^﻿/, '');
}

export function detectDelimiter(text) {
  const firstLines = text.split(/\r?\n/).slice(0, 5).join('\n');
  let best = ',', bestN = -1;
  for (const d of [',', ';', '\t', '|']) {
    const n = parseCsv(firstLines, d).slice(0, 5).reduce((m, r) => m + r.length, 0);
    if (n > bestN) { best = d; bestN = n; }
  }
  return best;
}

export function parseCsv(text, delim) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

// ---- Detectarea tipului unei coloane
const RE = {
  date: /^(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})$/,
  datetime: /^(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})[ T]+\d{1,2}[:.]\d{2}([:.]\d{2})?$/,
  time: /^\d{1,2}:\d{2}(:\d{2})?$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  url: /^(https?:\/\/|www\.)\S+$/i,
  phone: /^\+?[\d\s\-().\/]{7,}$/,
};
const BOOL_WORDS = new Set(['da', 'nu', 'true', 'false', 'yes', 'no', 'x']);
const MONEY = /(suma|sumă|pret|preț|valoare|total|cost|lei|ron|eur|plata|plată|platit|achitat|incasat|încasat|sold|tarif)/i;

function decimalsOf(s) {
  const t = s.trim().replace(/\s/g, '');
  const m = /[.,](\d+)$/.exec(t);
  // „1.234” fără virgulă e ambiguu; îl tratăm ca zecimal doar dacă nu are exact 3 cifre după punct
  return m ? m[1].length : 0;
}

export function inferField(name, values) {
  const vals = values.map(v => v.trim()).filter(v => v !== '');
  const f = newField('text');
  f.name = name;
  const info = { filled: vals.length, total: values.length, distinct: new Set(vals.map(norm)).size, reason: '' };
  if (!vals.length) { info.reason = 'coloană goală'; return { f, info }; }
  const all = re => vals.every(v => re.test(v));

  if (vals.every(v => BOOL_WORDS.has(norm(v))) && info.distinct <= 2) { f.type = 'bool'; info.reason = 'valori Da/Nu'; }
  else if (all(RE.datetime)) { f.type = 'datetime'; info.reason = 'dată și oră'; }
  else if (all(RE.date)) { f.type = 'date'; info.reason = 'dată'; }
  else if (all(RE.time)) { f.type = 'time'; info.reason = 'oră'; }
  else if (vals.every(v => { const n = parseNum(v); return n != null && !isNaN(n); }) && !vals.some(v => /^0\d/.test(v.trim()) && !/[.,]/.test(v))) {
    const dec = Math.max(...vals.map(decimalsOf));
    if (dec === 0 && vals.every(v => Number.isInteger(parseNum(v)))) {
      f.type = MONEY.test(name) ? 'currency' : 'int';
      if (f.type === 'currency') f.decimals = '2';
      info.reason = f.type === 'currency' ? 'sume (după nume)' : 'numere întregi';
    } else {
      f.type = MONEY.test(name) || dec === 2 ? 'currency' : 'decimal';
      f.decimals = String(Math.min(dec, 4));
      info.reason = f.type === 'currency' ? `sume cu ${dec} zecimale` : `numere cu ${dec} zecimale`;
    }
    if (can.sumavg(f.type)) { f.totals.sum = true; if (f.type !== 'currency') f.totals.avg = true; }
  }
  else if (all(RE.email)) { f.type = 'email'; info.reason = 'adrese email'; }
  else if (all(RE.url)) { f.type = 'url'; info.reason = 'linkuri'; }
  else if (all(RE.phone) && vals.every(v => v.replace(/\D/g, '').length >= 7)) { f.type = 'phone'; info.reason = 'numere de telefon'; }
  else {
    const long = vals.some(v => v.length > 80 || v.includes('\n'));
    f.type = long ? 'textarea' : 'text';
    // puține valori care se repetă -> „Alege din listă”
    if (!long && vals.length >= 3 && info.distinct <= Math.max(12, vals.length * 0.3) && info.distinct < vals.length) {
      f.list.on = true;
      f.list.values = [...new Map(vals.map(v => [norm(v), v])).values()].sort((a, b) => a.localeCompare(b, 'ro'));
      info.reason = `${info.distinct} valori care se repetă → listă`;
    } else {
      f.suggest = !long;
      info.reason = long ? 'text lung' : 'text';
    }
  }
  // fără celule goale -> propus ca Necesar
  if (info.filled === info.total && can.require(f.type) && info.total > 0) f.required = true;
  return { f, info };
}

// Verifică dacă valorile coloanei se pot converti în tipul ales.
function checkColumn(f, values) {
  const base = { ...f, list: { ...f.list, on: false } };
  let bad = 0, example = null;
  for (const v of values) {
    if (!v.trim()) continue;
    if (base.type === 'text' && f.list.multi) continue;
    const p = parseValue(base, v);
    if (p.error) { bad++; if (example == null) example = v; }
  }
  return { bad, example };
}

// ---- Pasul 1: alegerea fișierului
const pending = { data: null };

export async function startCsvImport(cid) {
  const file = await pickFile('.csv,.txt,text/csv,text/plain');
  if (!file) return;
  let text;
  try { text = await readCsvFile(file); } catch { return alertBox('Fișierul nu a putut fi citit.'); }
  const delim = detectDelimiter(text);
  const rows = parseCsv(text, delim);
  if (rows.length < 1 || rows[0].length < 1) return alertBox('Fișierul CSV este gol.');
  pending.data = { cid, fileName: file.name, rows, delim };
  go(`#/c/${cid}/import`);
}

// ---- Pasul 2: ecranul de verificare
export async function screenImport(ctx, el, cid) {
  const col = await db.getColectie(cid);
  ctx.back = '#/c/' + cid;
  ctx.setTitle('Import CSV');
  if (!col || !pending.data || pending.data.cid !== cid) {
    el.append(emptyState('Niciun fișier selectat', 'Alege din nou fișierul CSV.'));
    return;
  }
  const { rows, fileName, delim } = pending.data;
  let hasHeader = true;
  let tableName = fileName.replace(/\.[^.]+$/, '');
  let cols = [];
  let done = false;

  function build() {
    const header = hasHeader ? rows[0] : rows[0].map((_, i) => `Coloana ${i + 1}`);
    const body = hasHeader ? rows.slice(1) : rows;
    const width = Math.max(...rows.map(r => r.length));
    const used = [];
    cols = [];
    for (let i = 0; i < width; i++) {
      let name = (header[i] || '').trim().replace(/[[\]]/g, '') || `Coloana ${i + 1}`;
      name = uniqueName(name, used);
      used.push(name);
      const values = body.map(r => r[i] ?? '');
      const { f, info } = inferField(name, values);
      f.showInList = i < 4;
      cols.push({ f, info, values, include: true });
    }
    return body.length;
  }
  let nRows = build();

  ctx.canLeave = async () => done || (await modal({
    body: h('p', { class: 'msg' }, 'Renunți la import?'),
    buttons: [{ label: 'Nu', value: false, cls: 'ghost' }, { label: 'Renunță la import', value: true, cls: 'danger' }],
  }));

  const box = h('div', { class: 'editor' });
  el.append(box, h('div', { class: 'savebar' }, h('button', { type: 'button', class: 'btn primary block', onclick: create }, icon('check'), 'Creează tabelul')));

  function draw() {
    const delimName = { ',': 'virgulă', ';': 'punct și virgulă', '\t': 'Tab', '|': 'bară' }[delim];
    const out = [];
    out.push(h('section', { class: 'sec' },
      h('h3', {}, 'Tabel nou în „' + col.name + '”'),
      h('div', { class: 'frow' }, h('label', { class: 'flabel' }, 'Numele tabelului'),
        h('input', { type: 'text', value: tableName, oninput: e => { tableName = e.target.value; } })),
      h('label', { class: 'swrow' }, h('span', { class: 'grow' }, 'Primul rând conține numele coloanelor'),
        switchEl(hasHeader, v => { hasHeader = v; nRows = build(); draw(); })),
      h('p', { class: 'muted small' }, `${fileName} · ${nRows} rânduri · ${cols.length} coloane · separator: ${delimName}. `,
        'Tipurile și proprietățile de mai jos au fost detectate automat. Verifică-le și corectează-le; după import le poți modifica oricând din Design.')));

    cols.forEach((c, i) => {
      const f = c.f;
      const chk = checkColumn(f, c.values);
      const sample = [...new Set(c.values.filter(v => v.trim()))].slice(0, 3).join(' · ');
      const typeSel = h('select', {
        onchange: e => {
          f.type = e.target.value;
          if (!can.list(f.type)) f.list.on = false;
          if (f.type !== 'text') f.list.multi = false;
          if (!can.require(f.type)) f.required = false;
          if (!can.sumavg(f.type)) { f.totals.sum = f.totals.avg = false; }
          if (!can.minmaxTotal(f.type)) { f.totals.min = f.totals.max = false; }
          if (can.decimals(f.type) && f.decimals === '') f.decimals = f.type === 'currency' ? '2' : '';
          draw();
        },
      }, GROUPS.map(g => h('optgroup', { label: g },
        Object.entries(TYPES).filter(([k, v]) => v.grp === g && !['autonumber', 'formula', 'photo', 'signature', 'password', 'subtable'].includes(k))
          .map(([k, v]) => h('option', { value: k, selected: k === f.type }, v.label)))));
      const tot = [['count', 'Count']];
      if (can.sumavg(f.type)) tot.push(['sum', 'Sum'], ['avg', 'AVG']);
      if (can.minmaxTotal(f.type)) tot.push(['min', 'Min'], ['max', 'Max']);

      out.push(h('section', { class: 'sec csvcol' + (c.include ? '' : ' off') },
        h('div', { class: 'csvhead' },
          h('span', { class: 'colnr' }, String(i + 1)),
          h('input', { type: 'text', class: 'grow', value: f.name, 'aria-label': 'Nume câmp', oninput: e => { f.name = e.target.value; } }),
          switchEl(c.include, v => { c.include = v; draw(); })),
        c.include ? [
          h('div', { class: 'muted small' }, `Detectat: ${c.info.reason} · ${c.info.filled}/${c.info.total} completate · ${c.info.distinct} valori distincte`),
          sample ? h('div', { class: 'sample small' }, 'Ex.: ' + sample) : null,
          h('div', { class: 'frow' }, h('label', { class: 'flabel' }, 'Tip'), typeSel),
          chk.bad ? h('div', { class: 'warnbox small' }, icon('warn'), `${chk.bad} valori nu se potrivesc cu tipul ales (ex. „${chk.example}”) și vor rămâne goale.`) : null,
          can.require(f.type) ? h('label', { class: 'swrow' }, h('span', { class: 'grow' }, 'Necesar'), switchEl(f.required, v => { f.required = v; })) : null,
          can.list(f.type) ? h('label', { class: 'swrow' }, h('span', { class: 'grow' }, 'Alege din listă' + (f.list.on ? ` (${listValues(c).length} valori)` : '')), switchEl(f.list.on, v => { f.list.on = v; draw(); })) : null,
          f.type === 'text' && f.list.on ? h('label', { class: 'swrow' }, h('span', { class: 'grow' }, 'Selecție multiplă (valori separate prin virgulă)'), switchEl(f.list.multi, v => { f.list.multi = v; draw(); })) : null,
          can.suggest(f.type) && !f.list.on ? h('label', { class: 'swrow' }, h('span', { class: 'grow' }, 'Sugerează valori existente'), switchEl(f.suggest, v => { f.suggest = v; })) : null,
          h('label', { class: 'swrow' }, h('span', { class: 'grow' }, 'Vizibil în listă'), switchEl(f.showInList, v => { f.showInList = v; })),
          h('div', { class: 'checks inline' }, h('span', { class: 'muted small' }, 'Totaluri:'),
            tot.map(([k, l]) => h('label', { class: 'checkrow' }, switchEl(f.totals[k], v => { f.totals[k] = v; }), h('span', {}, l)))),
        ] : h('div', { class: 'muted small' }, 'Coloana nu va fi importată.')));
    });
    box.replaceChildren(...out);
  }

  function listValues(c) {
    const base = { ...c.f, list: { on: false } };
    const m = new Map();
    for (const raw of c.values) {
      const parts = c.f.list.multi ? raw.split(/\s*[,;]\s*/) : [raw];
      for (const p of parts) {
        if (!p.trim()) continue;
        const pv = parseValue(base, p);
        if (pv.error) continue;
        const s = show(base, pv.value);
        if (!m.has(norm(s))) m.set(norm(s), c.f.type === 'text' ? p.trim() : String(pv.value).replace('.', ','));
      }
    }
    return [...m.values()].sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }));
  }

  async function create() {
    const name = tableName.trim();
    if (!name) return toast('Introdu numele tabelului', 'err');
    const inc = cols.filter(c => c.include);
    if (!inc.length) return toast('Alege cel puțin o coloană', 'err');
    const names = new Set();
    for (const c of inc) {
      c.f.name = c.f.name.trim().replace(/[[\]]/g, '');
      if (!c.f.name) return toast('Fiecare câmp trebuie să aibă un nume', 'err');
      if (names.has(norm(c.f.name))) return toast(`Numele „${c.f.name}” apare de două ori`, 'err');
      names.add(norm(c.f.name));
    }
    const existing = await db.listTabele(cid);
    const t = {
      id: uid(), colectieId: cid, name: uniqueName(name, existing.map(x => x.name)), order: existing.length,
      fields: [], autoNext: {}, created: Date.now(),
    };
    for (const c of inc) {
      if (c.f.list.on) c.f.list.values = listValues(c);
      if (!c.f.list.on) c.f.list.values = [];
      t.fields.push(c.f);
    }
    const body = hasHeader ? rows.slice(1) : rows;
    const now = Date.now();
    let bad = 0;
    const recs = body.map((r, k) => {
      const data = {};
      cols.forEach((c, i) => {
        if (!c.include) return;
        const raw = (r[i] ?? '').trim();
        if (!raw) return;
        const f = c.f;
        if (f.type === 'text' && f.list.multi) { data[f.id] = raw.split(/\s*[,;]\s*/).filter(Boolean); return; }
        const p = parseValue({ ...f, list: { on: false } }, raw);
        if (p.error) { bad++; return; }
        if (!isEmpty(p.value)) data[f.id] = p.value;
      });
      return { id: uid(), tabelId: t.id, data, seq: k + 1, created: now, updated: now };
    });
    await db.saveTabel(t);
    await db.saveInregMany(recs);
    invalidate();
    done = true;
    pending.data = null;
    await alertBox(`Tabelul „${t.name}” a fost creat cu ${t.fields.length} câmpuri și ${recs.length} înregistrări.`
      + (bad ? `\n${bad} valori nu au putut fi convertite și au rămas goale.` : '')
      + '\nVerifică și finalizează proprietățile câmpurilor în Design.', 'Import finalizat');
    location.replace(`#/t/${t.id}/design`);
  }

  draw();
}

// ================= Import CSV în tabel existent (potrivire coloane -> câmpuri) =================
// Întoarce true dacă s-au încărcat înregistrări.
export async function importIntoTable(t, existingRecs) {
  const file = await pickFile('.csv,.txt,text/csv,text/plain');
  if (!file) return false;
  let text;
  try { text = await readCsvFile(file); } catch { await alertBox('Fișierul nu a putut fi citit.'); return false; }
  const rows = parseCsv(text, detectDelimiter(text));
  if (!rows.length) { await alertBox('Fișierul CSV este gol.'); return false; }
  const width = Math.max(...rows.map(r => r.length));
  const targets = t.fields.filter(f => !['autonumber', 'formula', 'subtable'].includes(f.type));
  if (!targets.length) { await alertBox('Tabelul nu are câmpuri care pot fi completate din CSV.'); return false; }

  const names = rows[0].map(c => norm(c.trim()));
  let hasHeader = targets.some(f => names.includes(norm(f.name)));
  const map = {}; // fid -> index coloană (-1 = nu se importă)
  const autoMap = () => {
    for (const f of targets) map[f.id] = hasHeader ? names.indexOf(norm(f.name)) : targets.indexOf(f) < width ? targets.indexOf(f) : -1;
  };
  autoMap();
  let mode = 'add';

  const box = h('div', { class: 'stack' });
  const draw = () => {
    const body = hasHeader ? rows.slice(1) : rows;
    const colLabel = i => {
      const head = hasHeader ? (rows[0][i] || '').trim() : '';
      const sample = body.find(r => (r[i] || '').trim())?.[i]?.trim() || '';
      return `${i + 1}. ${head || 'Coloana ' + (i + 1)}${sample && sample !== head ? ' (ex. ' + sample.slice(0, 24) + ')' : ''}`;
    };
    box.replaceChildren(h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, `${file.name}: ${body.length} rânduri, ${width} coloane.`),
      h('label', { class: 'swrow' }, switchEl(hasHeader, v => { hasHeader = v; autoMap(); draw(); }), h('span', {}, 'Primul rând este antet')),
      h('div', { class: 'flabel' }, 'Câmp din tabel ← coloană din CSV'),
      targets.map(f => h('div', { class: 'maprow' },
        h('span', { class: 'mapname' }, f.name, h('small', { class: 'muted' }, ' · ' + TYPES[f.type].label)),
        h('select', { onchange: e => { map[f.id] = +e.target.value; } },
          h('option', { value: -1, selected: map[f.id] < 0 }, '— nu se importă —'),
          Array.from({ length: width }, (_, i) => h('option', { value: i, selected: map[f.id] === i }, colLabel(i)))))),
      existingRecs.length ? h('div', { class: 'stack' },
        h('div', { class: 'flabel' }, `Tabelul are deja ${existingRecs.length} înregistrări`),
        h('select', { onchange: e => { mode = e.target.value; } },
          h('option', { value: 'add', selected: mode === 'add' }, 'Adaugă rândurile la cele existente'),
          h('option', { value: 'replace', selected: mode === 'replace' }, 'Înlocuiește toate înregistrările'))) : null,
    ));
  };
  draw();
  const ok = await modal({
    title: `Import CSV în „${t.name}”`, cls: 'wide', body: box,
    buttons: [
      { label: 'Renunță', value: false, cls: 'ghost' },
      {
        label: 'Importă', value: true, cls: 'primary',
        check: async () => {
          if (!targets.some(f => map[f.id] >= 0)) { toast('Alege cel puțin o coloană', 'err'); return false; }
          if (mode === 'replace') return confirmBox(`Ștergi cele ${existingRecs.length} înregistrări existente și le înlocuiești cu cele din fișier?`, 'Înlocuiește', true);
          return true;
        },
      },
    ],
  });
  if (!ok) return false;

  const body = hasHeader ? rows.slice(1) : rows;
  const now = Date.now();
  let seq = mode === 'add' ? existingRecs.reduce((m, r) => Math.max(m, r.seq || 0), 0) : 0;
  const autos = t.fields.filter(f => f.type === 'autonumber');
  if (mode === 'replace') autos.forEach(f => { t.autoNext[f.id] = 1; });
  let bad = 0, listAdded = 0;
  const recs = body.map(r => {
    const data = {};
    for (const f of targets) {
      const i = map[f.id];
      const raw = i >= 0 ? (r[i] ?? '').trim() : '';
      if (!raw) continue;
      const multi = isMulti(f) || (f.list?.on && f.list.multi); // și alegere multiplă din alt tabel
      const parts = multi ? raw.split(/\s*[,;]\s*/).filter(Boolean) : [raw];
      const vals = [];
      for (const p of parts) {
        const pv = parseValue({ ...f, list: { on: false } }, p);
        if (pv.error || isEmpty(pv.value)) { if (pv.error) bad++; continue; }
        let v = pv.value;
        if (f.list?.on) {
          const s = String(v);
          const known = f.list.values.find(x => norm(x) === norm(s));
          if (known != null) v = typeof v === 'number' ? v : known;
          else { f.list.values.push(s); listAdded++; }
        }
        vals.push(v);
      }
      if (vals.length) data[f.id] = multi ? vals : vals[0];
    }
    for (const f of autos) { const n = t.autoNext[f.id] || 1; data[f.id] = n; t.autoNext[f.id] = n + 1; }
    return { id: uid(), tabelId: t.id, data, seq: ++seq, created: now, updated: now };
  }).filter(r => Object.keys(r.data).some(k => !autos.some(f => f.id === k)));

  await db.saveTabel(t);
  if (mode === 'replace') await db.replaceInreg(t.id, recs);
  else await db.saveInregMany(recs);
  invalidate();
  await alertBox(`Au fost ${mode === 'replace' ? 'încărcate' : 'adăugate'} ${recs.length} înregistrări.`
    + (bad ? `\n${bad} valori nu au putut fi convertite și au rămas goale.` : '')
    + (listAdded ? `\n${listAdded} valori noi au fost adăugate în listele câmpurilor.` : ''), 'Import finalizat');
  return true;
}

export { goBack };
