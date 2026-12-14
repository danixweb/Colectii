// Expertul de raport (etapa 3, R8.1), în pași scurți pe telefon, ca în Access:
//   1. sursa  2. câmpurile  3. grupările  4. sortarea și totalurile  5. aspectul  6. orientarea și titlul
// și expertul de etichete (R8.3). Raportul creat se salvează în tabel; apelantul îl deschide (editor sau PDF).
import * as db from './db.js';
import { h, icon, modal, fieldRow, switchEl, toast, helpPair } from './ui.js';
import { uniqueName } from './format.js';
import { SOURCE_KINDS } from './report.js';
import { bysFor, BY_LABELS, FN_LABELS, MAX_LEVELS } from './aggregate.js';
import { groupable, dirLabels } from './groupsort.js';
import { buildReport, labelsReport, LAYOUT_NAMES, NO_REPORT, suggestPage } from './reportbuild.js';
import { LABEL_PRESETS } from './labels.js';
import { ftype } from './fields.js';

const STEPS = ['Sursa', 'Câmpurile', 'Grupările', 'Sortarea și totalurile', 'Aspectul', 'Orientarea și titlul'];
const isNumF = f => ['int', 'decimal', 'currency', 'autonumber'].includes(ftype(f)) || (f.type === 'formula' && (f.fres || 'number') === 'number');
const TOT_FNS = ['sum', 'avg', 'min', 'max'];

const radio = (name, items, cur, onPick) => h('div', { class: 'rw-radios', role: 'radiogroup' }, items.map(([k, l, sub, dis]) => h('label', { class: 'rw-radio' + (dis ? ' off' : '') },
  h('input', { type: 'radio', name, value: k, checked: k === cur, disabled: !!dis, onchange: () => onPick(k) }),
  h('span', {}, l, sub ? h('span', { class: 'muted small rw-sub' }, sub) : null))));
const check = (on, label, set) => h('label', { class: 'checkrow' }, switchEl(on, set), h('span', {}, label));

async function saveNew(t, fm) {
  fm.name = uniqueName(fm.name, (t.forms || []).map(x => x.name));
  t.forms = [...(t.forms || []), fm];
  await db.saveTabel(t);
  toast(`Raportul „${fm.name}” a fost creat`);
  return fm;
}

// -> raportul creat (salvat) sau null
export async function reportWizard(t) {
  const fields = t.fields.filter(f => !NO_REPORT.includes(f.type));
  const shown = fields.filter(f => f.showInList && f.type !== 'subtable');
  const st = {
    step: 0, source: { kind: 'table', sid: '' },
    fids: new Set((shown.length ? shown : fields.slice(0, 6)).map(f => f.id)),
    groups: [], sorts: [], totals: new Set(), count: false, pct: false, layout: 'tabular', page: null, title: t.name,
  };
  const sels = t.selections || [];
  const box = h('div', { class: 'stack rw' });
  let close;

  function stepBody() {
    switch (st.step) {
      case 0: return [
        h('p', { class: 'muted small' }, 'Ce înregistrări intră în raport?'),
        radio('rw-src', SOURCE_KINDS.filter(([k]) => k !== 'selection' || sels.length).map(([k, l]) => [k, l, {
          record: 'Fiecare înregistrare pe pagina ei (fișa PDF din formular)', table: 'Toate înregistrările tabelului', view: 'Cu filtrele, căutarea și tabul din listă, la deschidere', selection: 'O selecție salvată din listă',
        }[k]]), st.source.kind, k => { st.source.kind = k; if (k === 'selection' && !st.source.sid) st.source.sid = sels[0]?.id || ''; if (k === 'record') st.layout = 'columnar'; draw(); }),
        st.source.kind === 'selection' ? fieldRow('Selecția', h('select', { 'aria-label': 'Selecția', onchange: e => { st.source.sid = e.target.value; } },
          sels.map(x => h('option', { value: x.id, selected: x.id === st.source.sid }, x.name)))) : null,
      ];
      case 1: return [
        h('div', { class: 'fe-row' },
          h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { fields.forEach(f => st.fids.add(f.id)); draw(); } }, 'Toate'),
          h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { st.fids.clear(); draw(); } }, 'Niciunul')),
        h('div', { class: 'rw-list' }, fields.map(f => check(st.fids.has(f.id), f.name, v => { if (v) st.fids.add(f.id); else st.fids.delete(f.id); }))),
      ];
      case 2: {
        const gf = fields.filter(groupable);
        return [
          { help: 'Grupele au antet cu numele grupei și, cu totaluri, subsol. Ex.: Categorie, apoi Data pe luni. Fără grupare, înregistrările apar una după alta.' },
          ...st.groups.map((g, i) => {
            const f = t.fields.find(x => x.id === g.fid);
            return h('div', { class: 'gs-level' },
              h('div', { class: 'gs-head' }, h('span', { class: 'gs-lvl' }, `Grupare ${i + 1}`), h('span', { class: 'grow' }),
                h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Scoate gruparea', onclick: () => { st.groups.splice(i, 1); draw(); } }, icon('x'))),
              h('div', { class: 'gs-line' },
                h('select', { 'aria-label': 'Câmpul grupării', onchange: e => { const nf = t.fields.find(x => x.id === e.target.value); g.fid = nf.id; g.by = bysFor(nf).includes('month') ? 'month' : 'value'; draw(); } },
                  gf.map(x => h('option', { value: x.id, selected: x.id === g.fid }, x.name))),
                bysFor(f).length > 1 ? h('select', { 'aria-label': 'Gruparea pe', onchange: e => { g.by = e.target.value; g.n = e.target.value === 'prefix' ? 1 : e.target.value === 'interval' ? 10 : 0; } },
                  bysFor(f).map(b => h('option', { value: b, selected: b === g.by }, BY_LABELS[b]))) : null));
          }),
          st.groups.length < MAX_LEVELS && gf.length ? h('button', {
            type: 'button', class: 'btn ghost sm', onclick: () => {
              const used = new Set(st.groups.map(g => g.fid));
              const f = gf.find(x => !used.has(x.id) && x.group) || gf.find(x => !used.has(x.id)) || gf[0];
              st.groups.push({ fid: f.id, by: bysFor(f).includes('month') ? 'month' : 'value', n: 0, dir: 1 });
              draw();
            },
          }, icon('plus'), 'Adaugă o grupare') : null,
        ];
      }
      case 3: {
        const sf = fields.filter(groupable);
        const nums = fields.filter(f => st.fids.has(f.id) && isNumF(f));
        return [
          h('div', { class: 'flabel' }, 'Sortarea (în fiecare grupă)'),
          ...st.sorts.map((s, i) => h('div', { class: 'gs-line' },
            h('select', { 'aria-label': 'Câmpul sortării', onchange: e => { s.fid = e.target.value; draw(); } }, sf.map(x => h('option', { value: x.id, selected: x.id === s.fid }, x.name))),
            h('select', { 'aria-label': 'Ordinea', onchange: e => { s.dir = +e.target.value; } }, dirLabels(t.fields.find(x => x.id === s.fid), 'value').map((l, k) => h('option', { value: k ? -1 : 1, selected: (s.dir === -1) === !!k }, l))),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Scoate sortarea', onclick: () => { st.sorts.splice(i, 1); draw(); } }, icon('x')))),
          st.sorts.length < MAX_LEVELS && sf.length ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { st.sorts.push({ fid: sf[0].id, dir: 1 }); draw(); } }, icon('plus'), 'Adaugă o sortare') : null,
          h('div', { class: 'flabel' }, 'Totaluri' + (st.groups.length ? ' (pe fiecare grupă și pe tot raportul)' : ' (pe tot raportul)')),
          check(st.count, 'Numărul înregistrărilor', v => { st.count = v; }),
          ...nums.map(f => h('div', { class: 'rw-tot' }, h('span', { class: 'rw-tf' }, f.name),
            ...TOT_FNS.map(fn => check(st.totals.has(fn + ':' + f.id), FN_LABELS[fn], v => { const k = fn + ':' + f.id; if (v) st.totals.add(k); else st.totals.delete(k); })))),
          !nums.length ? h('p', { class: 'muted small' }, 'Pentru sume și medii alege câmpuri cu numere la pasul „Câmpurile”.') : null,
          st.groups.length ? check(st.pct, 'Și procentul fiecărei grupe din total (la sume și la număr)', v => { st.pct = v; }) : null,
        ];
      }
      case 4: return [
        radio('rw-lay', Object.entries(LAYOUT_NAMES).map(([k, l]) => [k, l, null, (k === 'stepped' || k === 'block') && !st.groups.length]), st.layout, k => { st.layout = k; }),
        !st.groups.length ? h('p', { class: 'muted small' }, '„În trepte” și „Bloc” sunt pentru rapoartele cu grupări.') : null,
      ];
      default: {
        if (!st.page) st.page = st.layout === 'columnar' ? 'A4P' : suggestPage(t, [...st.fids]);
        return [
          radio('rw-page', [['A4P', 'A4 portret'], ['A4L', 'A4 vedere (landscape)', st.layout !== 'columnar' && suggestPage(t, [...st.fids]) === 'A4L' ? 'potrivită pentru multe coloane' : null]], st.page, k => { st.page = k; }),
          fieldRow('Titlul raportului', h('input', { type: 'text', value: st.title, 'aria-label': 'Titlul raportului', oninput: e => { st.title = e.target.value; } })),
        ];
      }
    }
  }
  const spec = () => {
    const order = new Map(t.fields.map((f, i) => [f.id, i]));
    const totals = [...st.totals].map(k => { const [fn, fid] = k.split(':'); return { fn, fid }; }).filter(x => st.fids.has(x.fid));
    if (st.count) totals.unshift({ fn: 'count', fid: '' });
    return {
      name: st.title.trim() || t.name, title: st.title.trim() || t.name, source: { ...st.source },
      fids: [...st.fids].sort((a, b) => order.get(a) - order.get(b)), groups: st.groups, sorts: st.sorts, totals, pct: st.pct,
      layout: (st.layout === 'stepped' || st.layout === 'block') && !st.groups.length ? 'tabular' : st.layout, page: st.page || 'A4P',
    };
  };
  function draw() {
    const last = st.step === STEPS.length - 1;
    // indicația pasului: sub „?”, la capătul rândului „Pasul x din y”
    const body = stepBody().filter(Boolean);
    const hp = helpPair(body.filter(x => x.help).map(x => x.help));
    box.replaceChildren(
      h('div', { class: 'rw-steps small muted' + (hp ? ' has-help' : '') }, `Pasul ${st.step + 1} din ${STEPS.length}:\u00a0`, h('b', {}, STEPS[st.step]), hp?.btn),
      hp?.box,
      ...body.filter(x => !x.help),
      h('div', { class: 'modal-btns' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Renunță'),
        st.step ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { st.step--; draw(); } }, 'Înapoi') : null,
        h('button', {
          type: 'button', class: 'btn primary', onclick: () => {
            if (st.step === 1 && !st.fids.size) return toast('Alege cel puțin un câmp', 'err');
            if (st.step === 0 && st.source.kind === 'selection' && !st.source.sid) return toast('Alege selecția', 'err');
            if (!last) { st.step++; draw(); return; }
            close(spec());
          },
        }, last ? 'Creează raportul' : 'Mai departe')));
  }
  draw();
  const sp = await modal({ title: 'Raport nou', body: c => { close = c; return box; }, cls: 'rw-modal' });
  if (!sp) return null;
  return saveNew(t, buildReport(t, sp));
}

// Expertul de etichete: coala, câmpurile, codul. -> raportul creat sau null
export async function labelsWizard(t) {
  const fields = t.fields.filter(f => !['password', 'subtable', 'signature', 'gps', 'photo'].includes(f.type));
  const shown = fields.filter(f => f.showInList);
  const st = { preset: '3x7', fids: new Set((shown.length ? shown : fields).slice(0, 3).map(f => f.id)), code: '', codeFid: (fields.find(f => f.type === 'barcode') || fields[0])?.id || '', name: 'Etichete' };
  if (fields.some(f => f.type === 'barcode')) st.code = 'code128';
  const box = h('div', { class: 'stack' });
  const draw = () => box.replaceChildren(
    fieldRow('Coala', h('select', { 'aria-label': 'Coala', onchange: e => { st.preset = e.target.value; } }, Object.entries(LABEL_PRESETS).map(([k, p]) => h('option', { value: k, selected: k === st.preset }, p.name)))),
    h('div', { class: 'flabel' }, 'Câmpurile (cel mult 6, primul îngroșat)'),
    h('div', { class: 'rw-list' }, fields.map(f => check(st.fids.has(f.id), f.name, v => { if (v) st.fids.add(f.id); else st.fids.delete(f.id); }))),
    fieldRow('Cod pe etichetă', h('select', { 'aria-label': 'Cod pe etichetă', onchange: e => { st.code = e.target.value; draw(); } },
      [['', 'Fără'], ['code128', 'Cod de bare (Code 128)'], ['qr', 'Cod QR']].map(([k, l]) => h('option', { value: k, selected: k === st.code }, l)))),
    st.code ? fieldRow('Codul din câmpul', h('select', { 'aria-label': 'Codul din câmpul', onchange: e => { st.codeFid = e.target.value; } }, fields.map(f => h('option', { value: f.id, selected: f.id === st.codeFid }, f.name)))) : null,
    fieldRow('Numele raportului', h('input', { type: 'text', value: st.name, 'aria-label': 'Numele raportului', oninput: e => { st.name = e.target.value; } })));
  draw();
  const ok = await modal({ title: 'Etichete noi', help: 'Altă mărime: după creare, în editor › „Etichete” › Personalizat.', body: box, buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Creează etichetele', value: true, cls: 'primary' }] });
  if (!ok) return null;
  const order = new Map(t.fields.map((f, i) => [f.id, i]));
  return saveNew(t, labelsReport(t, { name: st.name.trim() || 'Etichete', preset: st.preset, fids: [...st.fids].sort((a, b) => order.get(a) - order.get(b)), code: st.code, codeFid: st.codeFid }));
}
