// Deschiderea rapoartelor (etapa 3, R6.5): „Rapoarte…” din meniul listei, cardul raportului din colecție,
// „Fișă PDF” din formular. Dialogul de deschidere cere parametrii („Între datele…”, „Categoria…”) și calitatea,
// apoi fișierul PDF gata se poate tipări, trimite sau salva.
import * as db from './db.js';
import { h, sheet, modal, toast, fieldRow, confirmBox, switchEl } from './ui.js';
import { go } from './nav.js';
import { isReport, migrateForm } from './sections.js';
import { normTable, ftype } from './fields.js';
import { computeView } from './records.js'; // cu sortarea pe câmpurile din alt tabel, ca lista
import { viewState } from './state.js';
import { normReport, renderReport, sourceRows, sourceLabel, applyParams, paramTexts, runsFor, QUALITY, PAGES, MANY_PAGES } from './report.js';
import { labelGeom, labelName } from './labels.js';

export const pageLabel = fm => (fm.page === 'labels' ? labelName(fm) : PAGES[fm.page]?.[2] || 'A4');

const QKEY = 'colectii.reportQuality';
const quality = () => { try { return localStorage.getItem(QKEY) === 'high' ? 'high' : 'normal'; } catch { return 'normal'; } };

export const reportsOf = t => (t.forms || []).filter(isReport).map(migrateForm);

// Meniul „Rapoarte…” al tabelului. o: { recs (toate înregistrările), viewRows (lista afișată acum) }
export async function reportsMenu(t, o) {
  const reps = reportsOf(t);
  const it = await sheet('Rapoarte', [
    reps.length ? { label: 'Rapoartele în Design…', icon: 'design', value: 'design' } : null,
    ...reps.map(fm => ({ label: fm.name, sub: `${sourceLabel(t, fm)} · ${pageLabel(fm)}`, icon: 'report', value: fm })),
    { label: 'Raport din lista afișată', sub: 'Tabelar, cu coloanele, gruparea și ordinea listei', icon: 'table', value: 'view' },
    { label: 'Raport nou cu expertul…', icon: 'plus', value: 'wizard' },
    { label: 'Etichete noi…', icon: 'grid', value: 'labels' },
  ].filter(Boolean));
  if (!it) return;
  if (it.value === 'design') return go(`#/t/${t.id}/design`);
  if (it.value === 'view') {
    const { reportFromView } = await import('./reportbuild.js');
    return runReport(t, reportFromView(t), o);
  }
  if (it.value === 'wizard' || it.value === 'labels') {
    const W = await import('./reportwizard.js');
    const fm = await (it.value === 'wizard' ? W.reportWizard(t) : W.labelsWizard(t));
    return fm ? runReport(t, fm, o) : undefined;
  }
  return runReport(t, it.value, o);
}

// Dialogul de deschidere: parametrii și calitatea. -> { vals, q } sau null
async function askOptions(t, fm) {
  const vals = {};
  let q = quality();
  const inputs = [];
  const lab = fm.page === 'labels' ? { startAt: 1, copies: labelGeom(fm).copies, outline: false } : null;
  if (lab) {
    const L = labelGeom(fm);
    inputs.push(
      fieldRow(`Începe de la eticheta nr. (1–${L.per}; pentru coli folosite parțial)`, h('input', { type: 'number', min: 1, max: L.per, value: 1, inputmode: 'numeric', 'aria-label': 'Începe de la eticheta nr.', oninput: e => { lab.startAt = +e.target.value || 1; } })),
      fieldRow('Copii pentru fiecare înregistrare', h('input', { type: 'number', min: 1, max: 99, value: lab.copies, inputmode: 'numeric', 'aria-label': 'Copii pentru fiecare înregistrare', oninput: e => { lab.copies = +e.target.value || 1; } })),
      h('label', { class: 'checkrow' }, switchEl(false, v => { lab.outline = v; }), h('span', {}, 'Contururile etichetelor (pagina de probă, pe hârtie obișnuită)')));
  }
  for (const p of fm.params || []) {
    const f = t.fields.find(x => x.id === p.fid);
    if (!f) continue;
    const type = ['date', 'datetime'].includes(ftype(f)) ? 'date' : p.kind === 'range' ? 'text' : 'text';
    const mode = type === 'text' && p.kind === 'range' ? 'decimal' : null;
    vals[p.id] = p.kind === 'range' ? { from: '', to: '' } : { value: '' };
    if (p.kind === 'range') {
      inputs.push(fieldRow(p.prompt || f.name, h('div', { class: 'two' },
        h('input', { type, inputmode: mode, placeholder: 'de la', 'aria-label': `${p.prompt || f.name}: de la`, oninput: e => { vals[p.id].from = e.target.value; } }),
        h('input', { type, inputmode: mode, placeholder: 'până la', 'aria-label': `${p.prompt || f.name}: până la`, oninput: e => { vals[p.id].to = e.target.value; } }))));
    } else {
      const id = 'rp-' + p.id;
      const opts = [...new Set((f.list?.values || []).map(v => (typeof v === 'object' ? v.label ?? v.v : v)).filter(Boolean))];
      inputs.push(fieldRow(p.prompt || f.name, h('input', { type: 'text', list: opts.length ? id : null, placeholder: 'gol = toate', 'aria-label': p.prompt || f.name, oninput: e => { vals[p.id].value = e.target.value; } }),
        opts.length ? h('datalist', { id }, opts.map(v => h('option', { value: v }))) : null));
    }
  }
  const ok = await modal({
    title: fm.name,
    body: h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, `Sursa: ${sourceLabel(t, fm)}.`),
      ...inputs,
      fieldRow('Calitatea', h('select', { 'aria-label': 'Calitatea', onchange: e => { q = e.target.value; } },
        Object.entries(QUALITY).map(([k, [, l]]) => h('option', { value: k, selected: k === q }, l))))),
    buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Deschide', value: true, cls: 'primary' }],
  });
  if (!ok) return null;
  try { localStorage.setItem(QKEY, q); } catch { /* nu contează */ }
  return { vals, q, ...(lab || {}) };
}

// Paginile raportului (fără dialog): pentru previzualizarea din editor și pentru teste.
export async function reportPages(t, fm0, { recs, viewRows = null, vals = {}, q = 'normal', title, startAt, copies, outline, onLayout, onPage, stop } = {}) {
  const fm = normReport(structuredClone(fm0));
  const rows = applyParams(t, fm, sourceRows(t, fm, recs, viewRows), vals);
  return renderReport(t, fm, runsFor(fm, rows), {
    title: title || `${t.name} · ${fm.name}`, px: QUALITY[q]?.[0], params: paramTexts(t, fm, vals), rowColors: fm.source?.kind === 'record' && fm.page !== 'labels',
    startAt, copies, outline, onLayout, onPage, stop,
    confirmMany: n => confirmBox(`Raportul are ${n} de pagini (peste ${MANY_PAGES}). Crearea poate dura și fișierul va fi mare. Continui?`, 'Continuă'),
  });
}

// Raportul, cu dialogul de deschidere, apoi previzualizarea (Tipărește / Trimite / PDF).
export async function runReport(t, fm0, { recs, viewRows = null } = {}) {
  const fm = migrateForm(fm0);
  const opt = await askOptions(t, fm);
  if (!opt) return;
  const rows = applyParams(t, normReport(structuredClone(fm)), sourceRows(t, fm, recs, viewRows), opt.vals);
  if ((fm.source?.kind === 'record' || fm.page === 'labels') && !rows.length && !opt.outline) return toast('Nicio înregistrare pentru raport', 'err');
  // previzualizarea pe ecran (R9): paginile apar pe măsură ce sunt gata; de acolo Tipărește / Trimite / PDF
  const { previewReport } = await import('./reportview.js');
  // „Design” duce direct la macheta raportului, dacă raportul e salvat în tabel (nu „Raport din lista afișată”)
  const saved = !!(await db.getTabel(t.id))?.forms?.some(x => x.id === fm.id);
  return previewReport({
    t, fm,
    onDesign: saved ? () => go(`#/t/${t.id}/form/${fm.id}`) : null,
    render: o => reportPages(t, fm, { recs, viewRows, vals: opt.vals, q: opt.q, startAt: opt.startAt, copies: opt.copies, outline: opt.outline, ...o }),
  });
}

// Din cardul raportului (ecranul colecției): tabelul și înregistrările se citesc acum; sursa „lista afișată”
// folosește lista tabelului așa cum a fost lăsată.
export async function openReport(tid, formId) {
  const t0 = await db.getTabel(tid);
  if (!t0) return toast('Tabelul nu mai există', 'err');
  const t = normTable(t0);
  const fm = reportsOf(t).find(f => f.id === formId);
  if (!fm) return toast('Raportul nu mai există', 'err');
  const recs = (await db.listInreg(tid)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  let viewRows = null;
  if (fm.source?.kind === 'view' || fm.source?.kind === 'record') {
    viewRows = computeView(t, recs, viewState(tid)).rows;
  }
  return runReport(t, fm, { recs, viewRows });
}
