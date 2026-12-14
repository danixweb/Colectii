// Ecranele graficelor (etapa 3, R2):
//   #/t/:tid/grafice            – graficele tabelului, cu imaginea fiecăruia;
//   #/t/:tid/grafic/:id         – graficul pe toată lățimea: atingere (valoare, detaliere), legendă, PNG / PDF, tabelul cu date;
//   #/t/:tid/grafic/:id/edit    – expertul pe pași (tip, categorie, valori, serii, selecție, stil), cu previzualizare
//                                 (id = new: grafic nou; state.chartDraft = propunerea din „Grafic din lista afișată”).
// Datele vin din charts.js, desenul din chartdraw.js (același cod îl folosesc rapoartele în R10).
import * as db from './db.js';
import { h, icon, toast, confirmBox, promptBox, sheet, fab, emptyState, modal, switchEl, fieldRow, helpPair } from './ui.js';
import { go, replace, render as rerender } from './nav.js';
import { state, cache, loadTable, viewState } from './state.js';
import { notFound } from './design.js';
import { computeRows } from './records.js';
import { loadSubs, subFields } from './subtable.js';
import { loadExt, chartExtIds, extGroups, extField } from './chartfields.js';
import { ftype } from './fields.js';
import { bysFor, BY_LABELS, FN_LABELS, aggregate as aggregateFn } from './aggregate.js';
import * as C from './charts.js';
import * as D from './chartdraw.js';
import { deliverFile } from './export.js';
import { safeFileName, fmtDate, todayISO, nowTime } from './format.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const GROUP_SKIP = ['photo', 'signature', 'password', 'subtable'];
export const groupFields = t => t.fields.filter(f => !GROUP_SKIP.includes(f.type));
const numFields = t => t.fields.filter(f => ['int', 'decimal', 'currency', 'autonumber', 'formula'].includes(ftype(f)) && f.type !== 'password');
const fieldOf = (t, id) => t.fields.find(f => f.id === id) || extField(t, id) || null;
const ROUND = ['pie', 'donut', 'kpi', 'gauge', 'calendar'];
const ONE = ['kpi', 'gauge']; // o singură cifră pe perioadă
const TYPE_SUB = {
  column: 'compară valori pe categorii', bar: 'pentru nume lungi sau multe categorii', line: 'evoluția în timp',
  area: 'evoluția și totalul în timp', combo: 'coloane și linie, cu a doua axă',
  scatter: 'un punct pe înregistrare: legătura dintre două câmpuri', histogram: 'cum se împart valorile unui câmp numeric',
  pareto: 'cele mai mari întâi, cu % cumulat (regula 80/20)', waterfall: 'cum se ajunge la total, pas cu pas', pie: 'părțile unui întreg', donut: 'părțile unui întreg, cu totalul', kpi: 'o singură cifră și variația',
  gauge: 'valoarea față de o țintă, cu benzi de culoare', calendar: 'câte un pătrat pe zi, colorat după valoare',
};

async function prepare(tid) {
  const t = await loadTable(tid);
  if (t) { await loadSubs(t, cache); await loadExt(t, chartExtIds(t)); }
  return t;
}
const chartsOf = t => (t.charts || []).map(C.normChart);

// Datele graficului: sursa „lista afișată” folosește starea curentă a listei (căutare, filtre, tab, sortare).
export function dataFor(t, c) {
  const recs = cache.records;
  const viewRows = c.source?.kind === 'view' ? computeRows(t, recs, viewState(t.id)) : null;
  const d = C.chartFor(t, recs, c, { viewRows });
  if (viewRows && viewRows.length !== recs.length) d.note = d.note || `Din lista afișată: ${viewRows.length} din ${recs.length} înregistrări.`;
  return d;
}
function sourceLabel(t, c) {
  if (c.source.kind === 'view') return 'lista afișată';
  if (c.source.kind === 'selection') { const s = (t.selections || []).find(x => x.id === c.source.sid); return s ? `selecția „${s.name}”` : 'selecție ștearsă'; }
  return 'tot tabelul';
}

// Mărimea desenului: multe categorii → graficul se lărgește (se derulează pe orizontală) sau, la bare, se lungește.
export function sizeFor(d, w) {
  const nC = d.cats?.length || 0, nS = Math.max(1, d.series?.length || 1);
  if (d.type === 'kpi') return { w, h: 180 };
  if (d.type === 'gauge') return { w, h: Math.round(Math.max(230, Math.min(320, w * 0.62))) };
  if (d.type === 'calendar') return { w: Math.max(w, D.calendarWidth(nC)), h: d.note ? 262 : 244 };
  if (d.type === 'pie' || d.type === 'donut') return { w, h: Math.round(Math.max(240, Math.min(420, w * 0.72))) };
  const grouped = d.stack === 'none' && nS > 1;
  if (d.type === 'bar') return { w, h: Math.max(260, nC * (grouped ? nS * 10 + 14 : 26) + 120) };
  if (d.type === 'scatter') return { w, h: Math.round(Math.min(460, Math.max(280, w * 0.72))) };
  const per = d.type === 'histogram' ? 16 : d.type === 'column' ? (grouped ? nS * 12 + 10 : 28) : 30;
  return { w: Math.max(w, nC * per + 80), h: Math.round(Math.min(420, Math.max(260, w * 0.68))) };
}

// Detaliere: lista tabelului cu înregistrările unei bare / felii, ca selecție temporară.
export function drill(t, ids, label) {
  const vs = viewState(t.id);
  Object.assign(vs, { q: '', filters: [], tab: null, ids: ids.slice(), fixedName: label, searchOpen: false });
  go('#/t/' + t.id);
}

// Graficul interactiv (SVG): atingerea unui semn arată valoarea și „Vezi înregistrările”, atingerea legendei
// ascunde / arată seria. o: { width, height, drill: false pentru previzualizare }
export function chartView(t, c, o = {}) {
  const box = h('div', { class: 'chart-box' });
  const hidden = new Set();
  let sc = null, d = null, tip = null;
  const closeTip = () => { tip?.remove(); tip = null; };
  // fresh = false: doar desenul se reface (ex. seria ascunsă din legendă), datele calculate rămân
  const draw = (fresh = true) => {
    closeTip();
    // o.rows(): înregistrările date de apelant (ex. Antetul / Subsolul formularului: lista din care s-a deschis)
    if (fresh || !d) d = o.rows ? C.chartData(t, o.rows() || [], c) : dataFor(t, c);
    d.hidden = [...hidden];
    const width = o.width || Math.max(280, Math.floor(box.clientWidth || box.parentElement?.clientWidth || 360));
    const sz = sizeFor(d, width);
    sc = D.buildScene(d, { w: sz.w, h: o.height || sz.h });
    box.innerHTML = D.toSVG(sc);
  };
  box.addEventListener('click', e => {
    const svg = box.querySelector('svg');
    if (!svg || !sc) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) * sc.w) / r.width, y = ((e.clientY - r.top) * sc.h) / r.height;
    const hit = D.hitTest(sc, x, y);
    if (!hit) return closeTip();
    if (hit.kind === 'legend') { if (hidden.has(hit.s)) hidden.delete(hit.s); else hidden.add(hit.s); draw(false); return; }
    closeTip();
    const it = hit.item;
    if (d.type === 'scatter') {
      // dispersie: punctul e o înregistrare
      const p = d.points[it.i];
      tip = h('div', { class: 'chart-tip', role: 'status' }, h('div', {}, it.tip),
        o.drill !== false && p ? h('button', { type: 'button', class: 'btn sm primary', onclick: ev => { ev.stopPropagation(); go(`#/t/${t.id}/r/${p.id}`); } },
          icon('edit'), 'Deschide înregistrarea') : null);
      return placeTip(e);
    }
    const ids = d.series[it.s]?.ids?.[it.i] || [];
    const label = [d.cats[it.i]?.label, d.series.length > 1 ? d.series[it.s]?.label : null].filter(Boolean).join(' · ');
    tip = h('div', { class: 'chart-tip', role: 'status' }, h('div', {}, it.tip),
      o.drill !== false && ids.length ? h('button', { type: 'button', class: 'btn sm primary', onclick: ev => { ev.stopPropagation(); drill(t, ids, label); } },
        icon('table'), `Vezi înregistrările (${ids.length})`) : null);
    placeTip(e);
  });
  // lângă punctul atins, în interiorul graficului
  const placeTip = e => {
    box.append(tip);
    const bx = box.getBoundingClientRect();
    const left = Math.min(Math.max(4, e.clientX - bx.left + box.scrollLeft - 40), box.scrollLeft + bx.width - tip.offsetWidth - 4);
    const top = e.clientY - bx.top - tip.offsetHeight - 12;
    tip.style.left = left + 'px';
    tip.style.top = (top < 4 ? e.clientY - bx.top + 16 : top) + 'px';
  };
  box.redraw = (fresh = true) => draw(fresh);
  box.data = () => d;
  return box;
}

// ================= Lista graficelor =================
export async function screenGrafice(ctx, el, tid) {
  const t = await prepare(tid);
  if (!t) return notFound(ctx, el);
  ctx.setTitle('Grafice – ' + t.name);
  ctx.back = '#/t/' + tid;
  const newChart = () => go(`#/t/${tid}/grafic/new/edit`);
  // subtabelele: graficul pe rândurile lor, grupat după câmpuri din acest tabel (R11 G6.3)
  const subs = [];
  for (const f of subFields(t)) {
    const ct = await db.getTabel(f.sub.tid);
    if (ct && ct.fields.length) subs.push(ct);
  }
  const subItems = subs.map(ct => ({ label: `Grafic pe ${ct.name}…`, sub: `grupat după câmpuri din ${t.name} (ex. suma liniilor pe client)`, icon: 'chart', run: () => subChart(t, ct) }));
  ctx.setActions([{
    icon: 'more', label: 'Meniu', run: () => sheet('Grafice', [
      { label: 'Grafic din lista afișată…', sub: 'tipul se propune după câmpul ales', icon: 'filter', run: () => quickChart(t) },
      ...subItems,
    ]),
  }]);
  const list = chartsOf(t).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  // graficele salvate în subtabele, cu datele lor
  const subLists = [];
  for (const ct of subs) {
    const cs = chartsOf(ct).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
    if (!cs.length) continue;
    await loadSubs(ct);
    await loadExt(ct, chartExtIds(ct));
    subLists.push({ ct, cs, recs: await db.listInreg(ct.id) });
  }
  el.append(fab(newChart, 'plus', 'Grafic nou'));
  if (!list.length && !subLists.length) {
    el.append(emptyState('Nu există grafice', 'Un grafic arată înregistrările tabelului grupate și adunate: de exemplu sumele pe luni sau numărul pe categorii.'),
      h('div', { class: 'center btnrow' },
        h('button', { type: 'button', class: 'btn primary', onclick: newChart }, icon('plus'), 'Grafic nou'),
        h('button', { type: 'button', class: 'btn', onclick: () => quickChart(t) }, icon('filter'), 'Din lista afișată'),
        subItems.map(it => h('button', { type: 'button', class: 'btn', onclick: it.run }, icon('chart'), it.label.replace('…', '')))));
    return;
  }
  const card = (tt, c, d) => h('div', { class: 'card tap chart-card', onclick: () => go(`#/t/${tt.id}/grafic/${c.id}`) },
    h('div', { class: 'chart-card-h' },
      h('div', { class: 'grow' }, h('div', { class: 'ttl' }, c.name), h('div', { class: 'sub' }, `${C.TYPE_LABELS[c.type]} · ${sourceLabel(tt, c)}`)),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Opțiuni', onclick: e => { e.stopPropagation(); chartMenu(tt, c); } }, icon('more'))),
    h('div', { class: 'chart-thumb', html: D.toSVG(D.buildScene(d, { w: 340, h: c.type === 'kpi' ? 110 : 150, header: false })) }));
  for (const c of list) el.append(card(t, c, dataFor(t, c)));
  for (const { ct, cs, recs } of subLists) {
    el.append(h('h3', { class: 'chart-sec' }, `Din ${ct.name} (subtabel)`));
    // „lista afișată” a subtabelului nu e deschisă aici: se folosesc toate rândurile
    for (const c of cs) el.append(card(ct, c, C.chartFor(ct, recs, c, { viewRows: recs })));
  }
}

// „Grafic pe Linii, grupat după câmpuri din Facturi”: expertul subtabelului, cu categoria = un câmp al principalului
export function subChartDraft(t, ct) {
  const fs = groupFields(t);
  const f = fs.find(x => x.choice?.on) || fs.find(x => x.type === 'text') || fs.find(x => ['date', 'datetime'].includes(ftype(x))) || fs[0];
  const money = numFields(ct).find(x => x.type === 'currency') || numFields(ct)[0];
  const values = [money ? { fn: 'sum', fid: money.id } : { fn: 'count', fid: '' }];
  const what = C.measureLabel(values[0], id => fieldOf(ct, id));
  const date = f && ['date', 'datetime'].includes(ftype(f));
  return C.normChart({
    name: f ? `${what} pe ${f.name}` : 'Grafic nou', type: date ? 'line' : 'column', values,
    cat: f ? { fid: '^' + f.id, by: date ? 'month' : 'value' } : null,
    ...(date ? {} : { sort: { by: 'value', dir: -1 }, top: 12 }),
  });
}
function subChart(t, ct) {
  state.chartDraft = subChartDraft(t, ct);
  go(`#/t/${ct.id}/grafic/new/edit`);
}

async function saveCharts(t) { await db.saveTabel(t); }
function chartMenu(t, c, inView = false) {
  return sheet(c.name, [
    // deschiderea = atingerea cardului; pe graficul deschis, „Modifică” e butonul de sus
    !inView ? { label: 'Modifică (expertul)', icon: 'edit', run: () => go(`#/t/${t.id}/grafic/${c.id}/edit`) } : null,
    { label: 'Redenumește', icon: 'pen', run: async () => {
      const n = await promptBox('Numele graficului', c.name, { okLabel: 'Salvează' });
      if (!n) return;
      C.putChart(t, { ...c, name: n });
      await saveCharts(t);
      rerender();
    } },
    { label: 'Duplică', icon: 'copy', run: async () => {
      const copy = C.putChart(t, { ...structuredClone(c), id: null, name: c.name + ' (copie)', created: null });
      await saveCharts(t);
      go(`#/t/${t.id}/grafic/${copy.id}`);
    } },
    { label: 'Șterge graficul', icon: 'trash', danger: true, run: async () => {
      if (!(await confirmBox(`Ștergi graficul „${c.name}”? Înregistrările rămân.`, 'Șterge', true))) return;
      C.dropChart(t, c.id);
      await saveCharts(t);
      toast('Graficul a fost șters');
      if (inView) replace(`#/t/${t.id}/grafice`); else rerender();
    } },
  ]);
}

// ================= Graficul pe tot ecranul =================
export async function screenGrafic(ctx, el, tid, cid) {
  const t = await prepare(tid);
  const c = t && chartsOf(t).find(x => x.id === cid);
  if (!c) return notFound(ctx, el);
  ctx.setTitle(c.name);
  ctx.back = `#/t/${tid}/grafice`;
  // deschis dintr-un panou de bord: perioada panoului se aplică și aici (o singură dată, la deschidere)
  const df = state.dashFilter?.tid === tid && state.dashFilter?.chartId === cid ? state.dashFilter : null;
  state.dashFilter = null;
  if (df?.back) ctx.back = df.back;
  const filtered = () => {
    const recs = cache.records;
    const viewRows = c.source?.kind === 'view' ? computeRows(t, recs, viewState(t.id)) : null;
    const rows = C.chartRows(t, recs, c, { viewRows }) || [];
    return C.filterByDate(t, rows, df.fid, df.from, df.to);
  };
  const view = chartView(t, c, df?.fid ? { rows: filtered } : {});
  ctx.setActions([
    { icon: 'edit', label: 'Modifică', run: () => go(`#/t/${tid}/grafic/${c.id}/edit`) },
    { icon: 'share', label: 'Trimite imaginea', run: () => sharePng(t, c, view.data()) },
    { icon: 'more', label: 'Meniu', run: () => sheet(c.name, [
      { label: 'Tabelul cu date', sub: 'valorile graficului, pe rânduri', icon: 'grid', run: () => dataTable(view.data()) },
      { label: 'PDF (o pagină A4)', icon: 'save', run: () => chartPdf(t, c, view.data()) },
      { label: 'Mai multe…', icon: 'more', run: () => chartMenu(t, c, true) },
    ]) },
  ]);
  const n = view => view.data()?.n ?? 0;
  const info = h('div', { class: 'hint' });
  el.append(view, info);
  view.redraw();
  info.textContent = `Sursa: ${sourceLabel(t, c)}${df?.fid ? `, filtrul panoului: ${df.label}` : ''} (${plural(n(view), 'înregistrare', 'înregistrări')}). `
    + (ONE.includes(c.type) ? '' : c.type === 'calendar' ? 'Atinge o zi pentru valoare și înregistrări.' : 'Atinge o bară, un punct sau o felie pentru valoare și înregistrări; atinge legenda ca să ascunzi o serie.');
  let rt;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { if (view.isConnected) view.redraw(false); }, 200); };
  window.addEventListener('resize', onResize);
  ctx.destroy = () => window.removeEventListener('resize', onResize);
}

// Tabelul cu valorile graficului (citirea fără culori; valorile se pot copia)
export function dataTable(d) {
  if (!d) return;
  let head, rows;
  let more = '';
  if (d.type === 'scatter') {
    // dispersie: un rând pe punct (cel mult 1.000)
    head = ['', d.xName, d.yName, ...(d.sizeName ? [d.sizeName] : []), ...(d.series.length > 1 ? ['Culoare'] : [])];
    const pts = (d.points || []).slice(0, 1000);
    rows = pts.map(p => [p.label || '', d.fmtX(p.x), d.fmt(p.y), ...(d.sizeName ? [p.z == null ? '' : String(p.z).replace('.', ',')] : []), ...(d.series.length > 1 ? [d.series[p.s]?.label || ''] : [])]);
    if ((d.points || []).length > pts.length) more = `Primele ${pts.length} din ${d.points.length} puncte.`;
  } else if (d.type === 'kpi' || d.type === 'gauge') {
    head = ['', d.kpi?.name || 'Valoare'];
    rows = [[d.kpi?.label || 'Total', d.fmt(d.kpi?.value)], ...(d.kpi?.prevLabel ? [[d.kpi.prevLabel, d.fmt(d.kpi.prev)]] : []),
      ...(d.type === 'gauge' && d.kpi?.target != null ? [[d.kpi.targetName ? `Ținta (${d.kpi.targetName})` : 'Ținta', d.fmt(d.kpi.target)]] : [])];
  } else if (d.type === 'calendar') {
    // doar zilele cu valoare
    head = ['', d.series[0]?.label || 'Valoare'];
    rows = d.cats.map((c, i) => [c.label, d.series[0].values[i]]).filter(r => r[1] != null).map(([l, v]) => [l, d.fmt(v)]);
  } else {
    head = ['', ...d.series.map(s => s.label)];
    rows = d.cats.map((c, i) => [c.label, ...d.series.map(s => d.fmt(s.values[i]))]);
  }
  return modal({
    title: d.title, cls: 'wide',
    body: h('div', { class: 'chart-table' }, more ? h('p', { class: 'hint' }, more) : null, h('table', {},
      h('thead', {}, h('tr', {}, head.map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(r => h('tr', {}, r.map((x, k) => h(k ? 'td' : 'th', {}, x))))))),
    buttons: [{ label: 'Închide', value: true, cls: 'primary' }],
  });
}

// ---- Ieșiri: imagine PNG (pe alb, pentru trimis) și PDF A4 (graficul la 200 dpi)
const stamp = () => fmtDate(todayISO()) + ' ' + nowTime();
export function exportScene(d, w = 720) {
  const sz = sizeFor(d, w);
  return D.buildScene(d, { w: sz.w, h: sz.h, theme: 'light' });
}
async function sharePng(t, c, d) {
  if (!d) return;
  const blob = await D.toPNG(exportScene(d), 2);
  return deliverFile(blob, safeFileName(c.name) + '.png', c.name);
}
// Pagina A4 (orientare peisaj) cu graficul și o notă jos: { page, blob }
export async function chartPdfPage(t, c, d) {
  const { PX, FONT, buildPdf } = await import('./pdf.js');
  const W = 297 * PX, H = 210 * PX;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#666'; g.font = `${3 * PX}px ${FONT}`; g.textBaseline = 'alphabetic';
  g.fillText(`${t.name} · ${sourceLabel(t, c)} · ${plural(d.n, 'înregistrare', 'înregistrări')} · generat ${stamp()}`, 12 * PX, H - 8 * PX);
  const pageBlob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.9));
  // graficul: imagine separată, cât mai mare în caseta de 273 × 176 mm, la 200 dpi
  const sc = exportScene(d, 900);
  const box = { x: 12, y: 12, w: 273, h: 176 };
  const s = Math.min(box.w / sc.w, box.h / sc.h);
  const wmm = sc.w * s, hmm = sc.h * s;
  const k = ((wmm / 25.4) * 200) / sc.w;
  const ic = D.drawCanvas(sc, document.createElement('canvas'), k);
  const imgBlob = await new Promise(res => ic.toBlob(res, 'image/jpeg', 0.92));
  const page = {
    bytes: new Uint8Array(await pageBlob.arrayBuffer()), w: W, h: H,
    images: [{ bytes: new Uint8Array(await imgBlob.arrayBuffer()), pw: ic.width, ph: ic.height, x: box.x + (box.w - wmm) / 2, y: box.y, w: wmm, h: hmm }],
  };
  return { page, blob: buildPdf([page], true, c.name) };
}
async function chartPdf(t, c, d) {
  if (!d) return;
  toast('Se creează PDF-ul…');
  const { page, blob } = await chartPdfPage(t, c, d);
  return deliverFile(blob, safeFileName(c.name) + '.pdf', c.name, [page]);
}

// ================= „Grafic din lista afișată”: tipul propus după câmpul ales =================
export function suggest(t, f) {
  const ty = ftype(f);
  const money = numFields(t).find(x => x.type === 'currency' && x.id !== f.id);
  const values = [money ? { fn: 'sum', fid: money.id } : { fn: 'count', fid: '' }];
  const what = C.measureLabel(values[0], id => fieldOf(t, id));
  if (['date', 'datetime'].includes(ty)) return { type: 'line', cat: { fid: f.id, by: 'month' }, values, name: `${what} pe lună` };
  if (ty === 'bool') return { type: 'donut', cat: { fid: f.id, by: 'value' }, values, name: `${what} – ${f.name}` };
  if (C.isNumField(f)) return { type: 'histogram', cat: { fid: f.id, by: 'interval', n: 0 }, values: [{ fn: 'count', fid: '' }], name: `Cum se împarte ${f.name}` };
  return { type: 'column', cat: { fid: f.id, by: 'value' }, values, sort: { by: 'value', dir: -1 }, top: 12, name: `${what} pe ${f.name}` };
}
const suggestLabel = s => ({ line: 'linie pe lună', donut: 'inel', column: 'coloane, cele mai mari întâi', histogram: 'histogramă (cum se împart valorile)' }[s.type]);
export async function quickChart(t) {
  const fs = groupFields(t);
  if (!fs.length) return toast('Tabelul nu are câmpuri potrivite pentru grafic', 'err');
  const it = await sheet('Grafic din lista afișată – după câmpul', fs.map(f => {
    const s = suggest(t, f);
    return { label: f.name, sub: suggestLabel(s), icon: s.type === 'line' ? 'clock' : 'grid', value: f };
  }));
  if (!it) return;
  state.chartDraft = C.normChart({ ...suggest(t, it.value), source: { kind: 'view' } });
  go(`#/t/${t.id}/grafic/new/edit`);
}

// ================= Expertul =================
// Pașii expertului, după tip: la Dispersie, „Categorie” devine „Axa X”, „Valori” devine „Axa Y”, „Serii” devine
// „Culoare după”; Histograma nu are pasul Valori (numără înregistrările din fiecare interval).
export function stepsFor(type) {
  if (type === 'scatter') return [['type', 'Tip'], ['cat', 'Axa X'], ['values', 'Axa Y'], ['split', 'Culoare după'], ['source', 'Selecție'], ['style', 'Stil']];
  if (type === 'pareto' || type === 'waterfall') return [['type', 'Tip'], ['cat', 'Categorie'], ['values', 'Valori'], ['source', 'Selecție'], ['style', 'Stil']];
  if (type === 'gauge') return [['type', 'Tip'], ['cat', 'Perioada'], ['values', 'Valoare și țintă'], ['source', 'Selecție'], ['style', 'Stil']];
  if (type === 'calendar') return [['type', 'Tip'], ['cat', 'Data'], ['values', 'Valori'], ['source', 'Selecție'], ['style', 'Stil']];
  if (type === 'kpi') return [['type', 'Tip'], ['cat', 'Perioada'], ['values', 'Valori'], ['source', 'Selecție'], ['style', 'Stil']];
  if (type === 'histogram') return [['type', 'Tip'], ['cat', 'Câmpul'], ['split', 'Serii'], ['source', 'Selecție'], ['style', 'Stil']];
  return [['type', 'Tip'], ['cat', 'Categorie'], ['values', 'Valori'], ['split', 'Serii'], ['source', 'Selecție'], ['style', 'Stil']];
}
function defaultChart(t) {
  const fs = groupFields(t);
  const f = fs.find(x => x.choice?.on) || fs.find(x => ['text'].includes(x.type)) || fs.find(x => ['date', 'datetime'].includes(ftype(x))) || fs[0];
  return C.normChart({ name: 'Grafic nou', ...(f ? suggest(t, f) : {}), ...(f ? {} : { cat: null }) });
}

export async function screenGraficEdit(ctx, el, tid, cid) {
  const t = await prepare(tid);
  if (!t) return notFound(ctx, el);
  await loadExt(t); // toate câmpurile din alte tabele, pentru alegere (R11 G6)
  const isNew = cid === 'new';
  let c;
  if (isNew) { c = state.chartDraft ? C.normChart(state.chartDraft) : defaultChart(t); state.chartDraft = null; }
  else c = chartsOf(t).find(x => x.id === cid);
  if (!c) return notFound(ctx, el);
  c = structuredClone(c);
  let step = 0, dirty = isNew;
  ctx.setTitle(isNew ? 'Grafic nou' : 'Modifică graficul');
  ctx.back = isNew ? `#/t/${tid}/grafice` : `#/t/${tid}/grafic/${c.id}`;

  const save = async () => {
    c = C.normChart({ ...c, name: (c.name || '').trim() || 'Grafic' });
    C.putChart(t, c);
    await db.saveTabel(t);
    dirty = false;
    toast('Graficul a fost salvat');
    // creat din „Adaugă un grafic” al unui panou: se pune pe panou și ne întoarcem acolo
    const da = state.dashAdd;
    state.dashAdd = null;
    if (isNew && da?.tid === tid) {
      const { addTile } = await import('./dashboard.js');
      if (await addTile(da.cid, da.did, tid, c.id)) return replace(`#/c/${da.cid}/panou/${da.did}`);
    }
    replace(`#/t/${tid}/grafic/${c.id}`);
  };
  ctx.setActions([
    { icon: 'x', label: 'Renunță', run: () => go(ctx.back) },
    { icon: 'check', label: 'Salvează', run: save },
  ]);
  ctx.canLeave = async () => !dirty || confirmBox('Renunți la modificările graficului?', 'Renunță la modificări', true, 'Continuă editarea');

  const prev = h('div', { class: 'chart-prev' });
  const stepsEl = h('div', { class: 'chips chart-steps', role: 'tablist' });
  const panel = h('div', { class: 'stack chart-panel' });
  const navEl = h('div', { class: 'btnrow chart-nav' });
  el.append(prev, stepsEl, panel, navEl);

  let view = null;
  const redraw = () => {
    c = C.normChart(c);
    view = chartView(t, c, { drill: false, height: c.type === 'kpi' ? 170 : c.type === 'gauge' ? 250 : c.type === 'calendar' ? 244 : 230 });
    prev.replaceChildren(view);
    view.redraw();
  };
  const changed = (panelToo = true) => { dirty = true; redraw(); if (panelToo) drawPanel(); };
  // Combinat: fără împărțire pe serii și fără stivuire; cu o singură valoare, se adaugă numărul înregistrărilor pe a doua axă
  const toCombo = () => {
    c.split = null; c.stack = 'none';
    if (c.values.length < 2) c.values.push({ fn: 'count', fid: '', as: 'line', axis: 'y2' });
    c.values = c.values.map((v, i) => ({ ...v, as: v.as || (i === 0 ? 'column' : 'line') }));
  };
  // Dispersie: axa X = un câmp număr sau dată, axa Y = un câmp număr (altul, dacă există)
  const axisXFields = () => t.fields.filter(f => (C.isNumField(f) || C.isDateField(f)));
  // was = tipul de dinainte: câmpul histogramei devine axa Y, iar pe X vine o dată (sau alt număr)
  const toScatter = was => {
    const nf = numFields(t), xs = axisXFields();
    const fromHist = was === 'histogram' && nf.some(f => f.id === c.cat?.fid) ? c.cat.fid : null;
    if (fromHist) {
      const x = xs.find(f => C.isDateField(f)) || xs.find(f => f.id !== fromHist) || xs[0];
      c.cat = { fid: x.id, by: 'value', n: 0 };
    } else if (!xs.some(f => f.id === c.cat?.fid)) c.cat = xs.length ? { fid: (xs.find(f => C.isDateField(f)) || xs[0]).id, by: 'value', n: 0 } : null;
    else c.cat = { ...c.cat, by: 'value', n: 0 };
    const y0 = fromHist && fromHist !== c.cat?.fid ? fromHist : c.values.find(v => v.fid && nf.some(f => f.id === v.fid) && v.fid !== c.cat?.fid)?.fid;
    c.values = [{ fn: 'sum', fid: y0 || (nf.find(f => f.id !== c.cat?.fid) || nf[0])?.id || '' }];
    c.stack = 'none';
    if (!['none', 'linear'].includes(c.style.trend)) c.style.trend = 'none';
  };
  // Histogramă: un câmp numeric, intervalele alese singure
  const toHist = () => {
    const nf = numFields(t);
    const f = nf.find(x => x.id === c.cat?.fid) || nf.find(x => x.id === c.values[0]?.fid) || nf[0];
    c.cat = f ? { fid: f.id, by: 'interval', n: 0 } : null;
    c.values = [{ fn: 'count', fid: '' }];
    c.stack = 'none'; c.sort = { by: 'cat', dir: 1 }; c.top = 0; c.style.trend = 'none';
    if (c.split?.fid === c.cat?.fid) c.split = null;
  };
  // Pareto: o valoare, ordonat descrescător; Cascadă: o valoare (sumă / număr), în ordinea categoriilor
  const toPareto = () => {
    c.split = null; c.stack = 'none'; c.values = [c.values[0]]; c.sort = { by: 'value', dir: -1 }; c.style.trend = 'none';
  };
  const toWaterfall = () => {
    c.split = null; c.stack = 'none'; c.style.trend = 'none';
    c.values = [{ ...c.values[0], fn: C.WATERFALL_FNS.includes(c.values[0].fn) ? c.values[0].fn : 'sum' }];
    if (c.sort.by === 'value') c.sort = { by: 'cat', dir: 1 };
  };
  // Cascadă: „scade din total” – înregistrările cu o anumită valoare a unui câmp (ex. Tip = Ieșire, Încasat = Nu)
  const minusEditor = () => {
    const v = c.values[0], mi = v.minus || null;
    const mf = mi ? fieldOf(t, mi.fid) : null;
    return h('div', { class: 'sec' }, h('h3', {}, 'Scade din total'),
      fieldRow('Câmpul care spune ce scade', select(mi?.fid || '', [['', '(nimic nu scade)'], ...groupFields(t).filter(f => !C.isNumField(f) && !C.isDateField(f)).map(f => [f.id, f.name])], fid => {
        const f = fieldOf(t, fid);
        c.values[0] = { ...v, minus: f ? { fid, value: valuesOf(f)[0] || '' } : undefined };
        if (!f) delete c.values[0].minus;
        changed();
      })),
      mf ? fieldRow('Valoarea care scade', select(mi.value, valuesOf(mf).map(x => [x, x]), value => { c.values[0] = { ...v, minus: { ...mi, value } }; changed(); })) : null,
      hint('Exemplu: venituri și cheltuieli în același tabel, cu un câmp Tip (Intrare / Ieșire): alege Tip și „Ieșire”, iar cheltuielile coboară cascada.'));
  };
  // Indicator: ținta e un număr sau un câmp numeric adunat pe perioadă
  const targetEditor = () => {
    const tg = c.target, nf = numFields(t);
    return h('div', { class: 'sec' }, h('h3', {}, 'Ținta'),
      seg(tg.kind, [['fixed', 'Un număr'], ['field', 'Dintr-un câmp']], kind => { c.target = { ...tg, kind, fid: kind === 'field' ? tg.fid || nf[0]?.id || '' : tg.fid }; changed(); }),
      tg.kind === 'fixed' ? fieldRow('Ținta', numIn(tg.value, v => { c.target = { ...c.target, value: v }; }, 'ex. 10000'))
        : h('div', { class: 'stack' },
          select(tg.fn, C.TARGET_FNS.map(fn => [fn, FN_LABELS[fn]]), fn => { c.target = { ...tg, fn }; changed(); }),
          select(tg.fid, nf.map(f => [f.id, f.name]), fid => { c.target = { ...tg, fid }; changed(); })),
      hint(tg.kind === 'field' ? 'Ținta se calculează din înregistrările aceleiași perioade (ex. Maxim „Bugetul lunii”).' : 'Benzile de culoare sunt procente din țintă (pasul Stil).'));
  };
  const toGauge = () => {
    c.split = null; c.stack = 'none'; c.values = [c.values[0]]; c.style.trend = 'none';
    const f = c.cat ? fieldOf(t, c.cat.fid) : null;
    if (!f || !C.isDateField(f)) { const df = t.fields.find(x => C.isDateField(x)); c.cat = df ? { fid: df.id, by: 'month', n: 0 } : null; }
  };
  const toCalendar = () => {
    c.split = null; c.stack = 'none'; c.values = [c.values[0]]; c.style.trend = 'none';
    const f = c.cat ? fieldOf(t, c.cat.fid) : null;
    const df = f && C.isDateField(f) ? f : t.fields.find(x => C.isDateField(x));
    c.cat = df ? { fid: df.id, by: 'day', n: 0 } : null;
  };
  // valorile unui câmp, cum apar în grafic (ex. Da / Nu)
  const valuesOf = f => aggregateFn(t, cache.records, { groups: [{ fid: f.id, by: 'value' }], measures: [{ fn: 'count' }] }).children.filter(x => !x.empty).map(x => x.label);
  // înapoi la un tip pe categorii: o dată grupată pe valoare devine pe lună, un număr pe interval rămâne pe valoare
  const fromXY = () => {
    const f = c.cat ? fieldOf(t, c.cat.fid) : null;
    if (f && C.isDateField(f) && c.cat.by === 'value') c.cat = { ...c.cat, by: 'month' };
    if (f && c.cat.by === 'interval' && !(c.cat.n > 0)) c.cat = { ...c.cat, by: 'value', n: 0 };
  };
  let deb;
  const typed = () => { dirty = true; clearTimeout(deb); deb = setTimeout(redraw, 250); };

  // options: [valoare, text] sau { group: titlu, items: [[valoare, text]…] } (grupele câmpurilor din alte tabele)
  const select = (value, options, onchange) => {
    const opt1 = ([v, l]) => h('option', { value: v, selected: String(v) === String(value ?? '') }, l);
    return h('select', { onchange: e => onchange(e.target.value) },
      options.map(o => (Array.isArray(o) ? opt1(o) : o.items.length ? h('optgroup', { label: o.group }, o.items.map(opt1)) : null)));
  };
  // câmpurile din alte tabele (înregistrarea principală, tabelele legate), ca grupe pentru select
  const extOpts = (ok = () => true, exclude = null) => extGroups(t).map(g => ({ group: g.label, items: g.fields.filter(f => ok(f) && f.id !== exclude).map(f => [f.id, f.shortName || f.name]) }));
  const groupOk = f => !GROUP_SKIP.includes(f.type);
  const seg = (value, options, onchange) => h('div', { class: 'seg', role: 'group' }, options.map(([v, l]) =>
    h('button', { type: 'button', class: String(v) === String(value) ? 'on' : '', onclick: () => onchange(v) }, l)));
  const numIn = (value, onchange, placeholder = '') => {
    const i = h('input', { type: 'text', inputmode: 'decimal', value: value ?? '', placeholder });
    i.addEventListener('input', () => { onchange(i.value.trim() === '' ? null : Number(i.value.replace(',', '.'))); typed(); });
    return i;
  };
  const textIn = (value, onchange, placeholder = '') => {
    const i = h('input', { type: 'text', value: value || '', placeholder });
    i.addEventListener('input', () => { onchange(i.value); typed(); });
    return i;
  };
  const swRow = (label, on, onchange) => h('label', { class: 'swrow' }, h('span', { class: 'grow' }, label), switchEl(on, v => { onchange(v); changed(false); }));
  // indicațiile pasului se adună sub „?” (la capătul rândului cu pașii); note = stări și avertismente, la vedere
  let helps = [], helpOpen = false;
  const hint = txt => { helps.push(txt); return null; };
  const note = txt => h('p', { class: 'hint' }, txt);
  const byOptions = f => bysFor(f).map(b => [b, BY_LABELS[b]]);
  const groupEditor = (g, onchange, exclude = null) => {
    const f = g ? fieldOf(t, g.fid) : null;
    return [
      f ? fieldRow('Grupare', select(g.by, byOptions(f), v => { onchange({ ...g, by: v, n: v === 'prefix' ? 1 : v === 'interval' ? 100 : 0 }); changed(); })) : null,
      f && (g.by === 'prefix' || g.by === 'interval') ? fieldRow(g.by === 'prefix' ? 'Câte caractere' : 'Mărimea intervalului', numIn(g.n, v => onchange({ ...g, n: v }))) : null,
    ];
  };
  const fieldSelect = (g, none, onchange, exclude = null) => select(g?.fid || '', [['', none], ...groupFields(t).filter(f => f.id !== exclude).map(f => [f.id, f.name]), ...extOpts(groupOk, exclude)], v => {
    const f = fieldOf(t, v);
    onchange(f ? { fid: v, by: bysFor(f)[0] === 'day' ? 'month' : bysFor(f)[0], n: 0 } : null);
    changed();
  });

  function drawPanel() {
    helps = [];
    const steps = stepsFor(c.type);
    if (step >= steps.length) step = steps.length - 1;
    const sid = steps[step][0];
    stepsEl.replaceChildren(...steps.map(([, s], i) => h('button', { type: 'button', class: 'chip' + (i === step ? ' on' : ''), role: 'tab', 'aria-selected': i === step ? 'true' : 'false', onclick: () => { step = i; drawPanel(); } }, `${i + 1}. ${s}`)));
    const round = ROUND.includes(c.type);
    const multi = c.split || c.values.length > 1;
    let body;
    const scat = c.type === 'scatter', hist = c.type === 'histogram';
    switch (sid) {
      case 'type': body = [
        h('div', { class: 'chart-types' }, C.CHART_TYPES.map(ty => h('button', { type: 'button', class: 'btn' + (c.type === ty ? ' on' : ''), onclick: () => { const was = c.type; c.type = ty; if (['scatter', 'histogram'].includes(was) && !['scatter', 'histogram'].includes(ty)) fromXY(); if (ty === 'combo') toCombo(); if (ty === 'scatter') toScatter(was); if (ty === 'histogram') toHist(); if (ty === 'pareto') toPareto(); if (ty === 'waterfall') toWaterfall(); if (ty === 'gauge') toGauge(); if (ty === 'calendar') toCalendar(); if (was === 'calendar' && ty !== 'calendar' && c.cat?.by === 'day') c.cat = { ...c.cat, by: 'month' }; changed(); } },
          h('span', { class: 'ttl' }, C.TYPE_LABELS[ty]), h('small', {}, TYPE_SUB[ty])))),
        ['column', 'bar', 'area'].includes(c.type) && multi ? fieldRow('Seriile', seg(c.stack, Object.entries(C.STACK_LABELS), v => { c.stack = v; changed(); })) : null,
      ]; break;
      case 'cat': body = c.type === 'calendar' ? [
        fieldRow('Câmpul dată', select(c.cat?.fid || '', [['', '(alege)'], ...t.fields.filter(f => C.isDateField(f)).map(f => [f.id, f.name]), ...extOpts(C.isDateField)], v => { c.cat = v ? { fid: v, by: 'day', n: 0 } : null; changed(); })),
        hint('Fiecare zi e un pătrat, colorat după valoarea zilei (pasul Valori). Coloanele sunt săptămânile, de luni (sus) la duminică (jos).'),
      ] : scat ? [
        fieldRow('Axa X (orizontală): un câmp număr sau dată', select(c.cat?.fid || '', [['', '(alege)'], ...axisXFields().map(f => [f.id, f.name]), ...extOpts(f => C.isNumField(f) || C.isDateField(f))], v => { c.cat = v ? { fid: v, by: 'value', n: 0 } : null; changed(); })),
        hint('Fiecare înregistrare e un punct: poziția pe orizontală e valoarea acestui câmp, pe verticală valoarea câmpului de la Axa Y.'),
      ] : hist ? [
        fieldRow('Câmpul numeric', select(c.cat?.fid || '', [['', '(alege)'], ...numFields(t).map(f => [f.id, f.name])], v => { c.cat = v ? { fid: v, by: 'interval', n: 0 } : null; changed(); })),
        fieldRow('Lățimea intervalului', numIn(c.cat?.n || null, v => { if (c.cat) c.cat = { ...c.cat, n: v > 0 ? v : 0 }; }, `automat (acum ${String(view?.data?.()?.binWidth ?? '').replace('.', ',')})`)),
        hint('Histograma arată câte înregistrări au valoarea în fiecare interval (ex. prețuri 0–100, 100–200…). Lățimea aleasă automat ține cont de câte valori sunt și cât de împrăștiate.'),
      ] : [
        fieldRow(ONE.includes(c.type) ? 'Perioada (pentru variație)' : 'Categoria (axa graficului)', fieldSelect(c.cat, '(niciuna – un singur total)', g => { c.cat = g; if (!g) c.split = null; })),
        ...groupEditor(c.cat, g => { c.cat = g; }),
        ONE.includes(c.type) ? hint('Alege un câmp dată grupat pe lună sau pe an: ' + (c.type === 'gauge' ? 'indicatorul' : 'cifra') + ' arată ultima perioadă, cu variația față de cea dinainte. Fără perioadă, arată totalul.') : null,
        c.type === 'pareto' && c.cat ? hint('La Pareto, categoriile sunt mereu de la cea mai mare la cea mai mică.') : null,
        extGroups(t).length ? hint(`Câmpurile din alte tabele (${extGroups(t).map(g => g.label.replace(/^Din /, '')).join('; ')}) sunt la sfârșitul listei. Rândurile fără legătură intră în „(fără valoare)”.`) : null,
        c.cat && !ONE.includes(c.type) && c.type !== 'pareto' ? fieldRow('Ordinea', seg(`${c.sort.by}:${c.sort.dir}`, [['cat:1', 'după categorie'], ['value:-1', 'cele mai mari'], ['value:1', 'cele mai mici']], v => { const [by, dir] = v.split(':'); c.sort = { by, dir: +dir }; changed(); })) : null,
        c.cat && !ONE.includes(c.type) ? fieldRow('Câte categorii', select(c.top, [[0, 'toate'], ...[3, 5, 8, 10, 12, 15, 20].map(n => [n, `primele ${n} + Altele`])], v => { c.top = +v; changed(); })) : null,
        c.cat && !['line', 'area', 'kpi', 'gauge'].includes(c.type) ? swRow('Arată grupa „(fără valoare)”', c.style.empty, v => { c.style.empty = v; }) : null,
      ]; break;
      case 'values': if (scat) {
        const nf = numFields(t);
        body = [
          fieldRow('Axa Y (verticală): un câmp număr', select(c.values[0]?.fid || '', [['', '(alege)'], ...nf.map(f => [f.id, f.name])], v => { c.values = [{ fn: 'sum', fid: v }]; changed(); })),
          fieldRow('Mărimea punctului (bule)', select(c.size || '', [['', '(aceeași pentru toate)'], ...nf.map(f => [f.id, f.name])], v => { c.size = v; changed(); })),
          hint('Cu „Mărimea punctului”, fiecare punct devine o bulă cu atât mai mare cu cât valoarea câmpului e mai mare.'),
        ];
        break;
      } else {
        const nf = numFields(t);
        const single = round || ['pareto', 'waterfall'].includes(c.type);
        const canAdd = !single && !c.split && c.values.length < C.MAX_SERIES;
        const wfall = c.type === 'waterfall';
        const combo = c.type === 'combo';
        body = [
          ...c.values.map((v, i) => h('div', { class: 'chart-val' },
            h('div', { class: 'grow stack' },
              // Combinat: forma seriei și axa ei
              combo ? h('div', { class: 'fe-row' },
                seg(v.as || (i === 0 ? 'column' : 'line'), [['column', 'Coloană'], ['line', 'Linie']], as => { c.values[i] = { ...v, as }; changed(); }),
                h('label', { class: 'swrow chart-y2' }, switchEl(v.axis === 'y2', on => { c.values[i] = { ...v, axis: on ? 'y2' : 'y' }; changed(); }), h('span', {}, 'Axa din dreapta'))) : null,
              select(v.fn, (wfall ? C.WATERFALL_FNS : C.CHART_FNS).map(fn => [fn, FN_LABELS[fn]]), fn => {
                c.values[i] = { ...v, fn, fid: fn === 'count' || fn === 'pct' ? v.fid : (nf.find(f => f.id === v.fid) || nf[0])?.id || '' };
                changed();
              }),
              select(v.fid, [
                ...(v.fn === 'count' || v.fn === 'pct' ? [['', 'înregistrările']] : []),
                ...(v.fn === 'count' ? t.fields.filter(f => !GROUP_SKIP.includes(f.type) || f.type === 'subtable') : nf).map(f => [f.id, f.name]),
              ], fid => { c.values[i] = { ...v, fid }; changed(); })),
            c.values.length > 1 ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Scoate valoarea', onclick: () => { c.values.splice(i, 1); changed(); } }, icon('trash')) : null)),
          canAdd ? h('button', { type: 'button', class: 'btn', onclick: () => { c.values.push({ fn: nf.length ? 'sum' : 'count', fid: nf[0]?.id || '' }); changed(); } }, icon('plus'), 'Adaugă o valoare (serie)') : null,
          !nf.length ? note('Tabelul nu are câmpuri numerice: se pot număra înregistrările.') : null,
          wfall ? minusEditor() : null,
          c.type === 'gauge' ? targetEditor() : null,
          single && !round ? hint(c.type === 'pareto' ? 'Pareto folosește o singură valoare: coloanele ei, de la mare la mic, și procentul cumulat pe axa din dreapta.' : 'Cascada adună pas cu pas o singură valoare (sumă sau număr); bara Total arată rezultatul.') : null,
          round ? hint('Plăcinta, inelul și cifra-cheie folosesc o singură valoare (prima).') : c.split ? hint('Cu împărțirea pe serii se folosește o singură valoare (prima).') : null,
          combo ? hint('Fiecare valoare se arată ca o coloană sau ca o linie. „Axa din dreapta” e pentru valorile pe altă scară (ex. sume în lei în stânga, numărul de înregistrări sau procente în dreapta).') : null,
        ];
        break;
      }
      case 'split': body = scat ? [
          fieldRow('Culoarea punctelor după câmpul', fieldSelect(c.split, '(o singură culoare)', g => { c.split = g; })),
          ...groupEditor(c.split, g => { c.split = g; }),
          hint('Câte o culoare pentru fiecare valoare a câmpului (cel mult 8; restul intră în „Altele”). Atingi legenda ca să ascunzi o culoare.'),
        ] : hist ? [
          fieldRow('Câte o histogramă pentru fiecare valoare a câmpului', fieldSelect(c.split, '(una singură)', g => { c.split = g; }, c.cat?.fid)),
          ...groupEditor(c.split, g => { c.split = g; }),
          hint('Histogramele se desenează una peste alta, transparente, ca să se poată compara (ex. prețurile pe categorii).'),
        ] : round || !c.cat || c.type === 'combo'
        ? [note(round ? 'Plăcinta, inelul și cifra-cheie nu se împart pe serii.' : c.type === 'combo' ? 'Graficul combinat are seriile lui (pasul 3, Valori), nu se împarte după un câmp.' : 'Alege întâi o categorie (pasul 2).')]
        : [
          fieldRow('Câte o serie pentru fiecare valoare a câmpului', fieldSelect(c.split, '(fără împărțire)', g => { c.split = g; if (g && c.stack === 'none' && c.type !== 'line') c.stack = 'stacked'; }, c.cat.fid)),
          ...groupEditor(c.split, g => { c.split = g; }),
          hint('Exemplu: categoria = Data (pe lună), seriile = Categorie: câte o culoare pentru fiecare categorie, în fiecare lună. Peste 8 serii, restul intră în „Altele”.'),
        ];
        break;
      case 'source': {
        const recs = cache.records;
        const opt = (on, label, sub, run) => h('button', { type: 'button', class: 'opt' + (on ? ' on' : ''), onclick: () => { run(); changed(); } },
          h('span', { class: 'grow' }, h('span', { class: 'ttl' }, label), h('small', { class: 'sheet-sub' }, sub)), on ? icon('check') : null);
        const nView = computeRows(t, recs, viewState(t.id)).length;
        body = [h('div', { class: 'opts' },
          opt(c.source.kind === 'table', 'Tot tabelul', plural(recs.length, 'înregistrare', 'înregistrări'), () => { c.source = { kind: 'table', sid: '' }; }),
          opt(c.source.kind === 'view', 'Lista afișată', `${plural(nView, 'înregistrare', 'înregistrări')} acum (după căutare, filtre și tab)`, () => { c.source = { kind: 'view', sid: '' }; }),
          ...(t.selections || []).map(s => opt(c.source.kind === 'selection' && c.source.sid === s.id, `Selecția „${s.name}”`,
            plural(C.chartRows(t, recs, { source: { kind: 'selection', sid: s.id } }).length, 'înregistrare', 'înregistrări'), () => { c.source = { kind: 'selection', sid: s.id }; }))),
          !(t.selections || []).length ? hint('Selecțiile se salvează din listă: ⋮ → Selecții salvate.') : null];
        break;
      }
      default: {
        const st = c.style;
        body = [
          fieldRow('Titlul (numele graficului)', textIn(c.name, v => { c.name = v; })),
          fieldRow('Subtitlul', textIn(st.subtitle, v => { st.subtitle = v; }, 'automat: ce arată graficul')),
          !['kpi', 'gauge', 'calendar'].includes(c.type) ? fieldRow('Valorile pe grafic', seg(st.labels, [['auto', 'Automat'], ['on', 'Da'], ['off', 'Nu']], v => { st.labels = v; changed(); })) : null,
          !round ? fieldRow('Legenda', seg(st.legend, [['auto', 'Automat'], ['off', 'Fără']], v => { st.legend = v; changed(); })) : null,
          fieldRow('Zecimale', select(st.dec ?? '', [['', 'automat'], ...[0, 1, 2, 3, 4].map(n => [n, String(n)])], v => { st.dec = v === '' ? null : +v; changed(); })),
          fieldRow('Unitatea (după număr)', textIn(st.suffix, v => { st.suffix = v; }, 'automat (ex. lei)')),
          ['column', 'bar', 'line', 'area', 'histogram', 'scatter'].includes(c.type) ? h('div', { class: 'sec' }, h('h3', {}, scat ? 'Axa Y' : 'Axa valorilor'),
            c.type === 'line' || scat ? swRow('Pornește de la zero', st.axis.zero, v => { st.axis.zero = v; }) : null,
            h('div', { class: 'chart-minmax' }, fieldRow('Minim', numIn(st.axis.min, v => { st.axis.min = v; }, 'automat')), fieldRow('Maxim', numIn(st.axis.max, v => { st.axis.max = v; }, 'automat'))),
            !scat && !hist && (c.stack === 'none' || c.type === 'line') ? swRow('Scară logaritmică', st.axis.log, v => { st.axis.log = v; }) : null) : null,
          c.type === 'gauge' ? h('div', { class: 'chart-minmax' },
            fieldRow('Banda roșie până la (% din țintă)', numIn(st.bands[0], v => { if (v > 0 && v < st.bands[1]) st.bands = [v, st.bands[1]]; })),
            fieldRow('Banda galbenă până la (%)', numIn(st.bands[1], v => { if (v > st.bands[0] && v <= 200) st.bands = [st.bands[0], v]; }))) : null,
          c.type === 'calendar' ? fieldRow('Câte luni', seg(st.months, C.CAL_MONTHS.map(m => [m, `ultimele ${m}`]), v => { st.months = +v; changed(); })) : null,
          c.type === 'calendar' ? hint('Lunile se numără până la ultima zi cu date. Pe telefon, harta mai lungă decât ecranul se derulează lateral.') : null,
          ['kpi', 'waterfall', 'gauge'].includes(c.type) ? swRow(c.type === 'gauge' ? 'Mai mult e mai bine (verde la țintă); altfel, verde jos' : 'Creșterea e bună (verde); altfel, roșu', st.upGood, v => { st.upGood = v; }) : null,
          C.TREND_TYPES.includes(c.type) ? fieldRow('Linie de tendință', select(st.trend, (scat ? ['none', 'linear'] : C.TRENDS).map(k => [k, C.TREND_LABELS[k]]), v => { st.trend = v; changed(); })) : null,
          C.TREND_TYPES.includes(c.type) && st.trend !== 'none' && view?.data?.()?.trendNote ? note(view.data().trendNote) : null,
          C.TREND_TYPES.includes(c.type) && st.trend !== 'none' ? hint((scat
            ? 'Dreapta care trece cel mai aproape de puncte. R² (între 0 și 1) spune cât de strânsă e legătura: aproape de 1 = punctele stau pe dreaptă, aproape de 0 = nu e o legătură liniară.'
            : 'Liniară: direcția generală. Medie mobilă: media ultimelor 3, 6 sau 12 categorii, care netezește variațiile.')) : null,
        ];
      }
    }
    panel.replaceChildren(...[body].flat().filter(Boolean));
    const hp = helpPair(helps);
    if (hp) {
      stepsEl.append(hp.btn);
      panel.prepend(hp.box);
      hp.setOpen(helpOpen);
      hp.btn.addEventListener('click', () => { helpOpen = !hp.box.hidden; });
    }
    navEl.replaceChildren(...[
      step > 0 ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { step--; drawPanel(); } }, icon('left'), 'Înapoi') : null,
      h('span', { class: 'grow' }),
      step < stepsFor(c.type).length - 1 ? h('button', { type: 'button', class: 'btn', onclick: () => { step++; drawPanel(); } }, 'Înainte', icon('right')) : null,
      h('button', { type: 'button', class: 'btn primary', onclick: save }, icon('check'), 'Salvează')].filter(Boolean));
  }
  redraw();
  drawPanel();
}
