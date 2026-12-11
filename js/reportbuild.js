// Machetele automate de raport (etapa 3, R8.2–R8.5), ca expertul de rapoarte din Access. Fără interfață: le folosesc
// expertul (reportwizard.js), „Raport din lista afișată”, șabloanele de tabele și testele.
//
// buildReport(t, spec) -> raportul (forma de pe disc). spec = {
//   name, title, source: { kind, sid }, fids: [câmpurile, în ordine], groups: [{ fid, by, n, dir }], sorts: [{ fid, dir }],
//   totals: [{ fn, fid }] (fid gol = numărul înregistrărilor), pct (și procentul din total), keep (ține grupa: 'first'…),
//   layout: 'tabular' | 'stepped' | 'block' | 'columnar', page: 'A4P' | 'A4L' }
// Aspectele:
//   tabular  – un rând pe înregistrare, numele coloanelor în Antetul paginii; grupele cu antet („Câmp: [Grupa]”)
//   stepped  – în trepte: valoarea fiecărei grupe în coloana ei, detaliile mai la dreapta
//   block    – bloc: valorile grupelor pe rândul primei înregistrări din grupă (fără antete de grupă)
//   columnar – pe coloane: fișa, câmp sub câmp, cu numele în stânga
// labelsReport(t, spec) – etichete pe coală: spec = { name, fids, preset, code: '' | 'code128' | 'qr', codeFid }
import { uid } from './format.js';
import { newItem, emptyStyle, generate, printHOf } from './formview.js';
import { migrateForm } from './sections.js';
import { ftype, groupField } from './fields.js';
import { newGroup, setHeader, setFooter, addTotal } from './groupsort.js';

export const LAYOUT_NAMES = { tabular: 'Tabelar (un rând pe înregistrare)', stepped: 'În trepte (grupele în coloana lor)', block: 'Bloc (grupele pe rândul primei înregistrări)', columnar: 'Pe coloane (fișă: câmp sub câmp)' };
export const NO_ROW = ['password', 'subtable', 'signature', 'gps'];   // nu intră într-un rând de tabel
export const NO_REPORT = ['password'];                                   // nu intră în niciun raport automat
const isNumF = f => ['int', 'decimal', 'currency', 'autonumber'].includes(ftype(f)) || (f.type === 'formula' && (f.fres || 'number') === 'number');
const weight = f => ({ textarea: 4, text: 3, email: 3, url: 3, barcode: 3, photo: 3, datetime: 3, bool: 1, time: 1.5 }[f.type] ?? (isNumF(f) ? 2 : 2));
const COLS = 24;
const ROW = 6; // mm

// Lățimile coloanelor (în unități de grilă), proporționale cu felul câmpului, care umplu exact `avail`.
export function columnWidths(fields, avail) {
  if (!fields.length) return [];
  const tw = fields.reduce((a, f) => a + weight(f), 0);
  const ws = fields.map(f => Math.max(1, Math.round((weight(f) / tw) * avail)));
  let diff = avail - ws.reduce((a, b) => a + b, 0);
  for (let i = ws.length - 1; diff !== 0 && i >= 0; i = (i - 1 + ws.length) % ws.length) {
    if (diff > 0) { ws[i]++; diff--; } else if (ws[i] > 1) { ws[i]--; diff++; } else if (ws.every(w => w <= 1)) break;
  }
  return ws;
}
// Vedere (landscape) când rândul ar fi prea înghesuit pe portret.
export const suggestPage = (t, fids) => (fids.map(id => t.fields.find(f => f.id === id)).filter(Boolean).reduce((a, f) => a + weight(f), 0) > 18 ? 'A4L' : 'A4P');

const style = o => ({ ...emptyStyle(), ...o });
const dateFmt = by => ({ month: 'mmmm yyyy', year: 'yyyy', day: 'dd.mm.yyyy' }[by] || '');

export function buildReport(t, spec) {
  const layout = LAYOUT_NAMES[spec.layout] ? spec.layout : 'tabular';
  const fieldsOf = ids => (ids || []).map(id => t.fields.find(f => f.id === id)).filter(f => f && !NO_REPORT.includes(f.type));
  const groups = (spec.groups || []).filter(g => t.fields.some(f => f.id === g.fid)).slice(0, 4);
  const gids = new Set(groups.map(g => g.fid));
  const columnar = layout === 'columnar';
  const cols = columnar ? 12 : COLS;
  const fm = migrateForm({
    id: uid(), name: spec.name || 'Raport', kind: 'report', page: spec.page === 'A4L' ? 'A4L' : 'A4P', margins: 12, cols, rowH: ROW, snap: true,
    known: t.fields.map(f => f.id), source: spec.source?.kind ? { kind: spec.source.kind, sid: spec.source.sid || '' } : { kind: 'table', sid: '' },
    groups: [], sorts: (spec.sorts || []).filter(s => t.fields.some(f => f.id === s.fid)).slice(0, 4).map(s => ({ fid: s.fid, dir: s.dir === -1 ? -1 : 1 })),
    sections: {},
  });
  const S = fm.sections;
  // Antetul raportului: titlul și data; Subsolul paginii: „Pagina x din n”
  S.reportHeader = { ...S.reportHeader, visible: true, items: [
    newItem('text', { text: spec.title || spec.name || t.name, x: 0, y: 0, w: cols, h: 2, showLabel: false, vs: style({ size: '16', b: true }) }),
    newItem('calc', { expr: '"Tipărit la " & FORMAT(DATE(); "dd.mm.yyyy")', x: 0, y: 2, w: cols, h: 1, showLabel: false, vs: style({ size: '8', color: '#666666' }) }),
  ] };
  S.pageFooter = { ...S.pageFooter, visible: true, items: [
    newItem('text', { text: spec.title || spec.name || t.name, x: 0, y: 0, w: Math.round(cols / 2), h: 1, showLabel: false, vs: style({ size: '7', color: '#777777' }) }),
    newItem('calc', { expr: '"Pagina " & [Page] & " din " & [Pages]', x: Math.round(cols / 2), y: 0, w: cols - Math.round(cols / 2), h: 1, showLabel: false, vs: style({ size: '7', color: '#777777', align: 'right' }) }),
  ] };
  for (const g of groups) {
    const f = t.fields.find(x => x.id === g.fid);
    fm.groups.push({ ...newGroup(f), by: g.by || newGroup(f).by, n: g.n ?? newGroup(f).n, dir: g.dir === -1 ? -1 : 1, keepTogether: spec.keep || 'first' });
  }

  let detailFields = fieldsOf(spec.fids);
  if (!columnar) detailFields = detailFields.filter(f => !NO_ROW.includes(f.type) && !(gids.has(f.id) && layout !== 'block'));
  if (columnar) {
    const fs = detailFields.filter(f => !gids.has(f.id));
    S.detail.items.push(...generate(t, 'left', cols, fs, 0, printHOf));
    const yEnd = S.detail.items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
    S.detail.items.push(newItem('line', { x: 0, y: yEnd, w: cols, h: 0.5, showLabel: false, vs: style({ color: '#bbbbbb' }) }));
    S.detail.keepTogether = true;
    fm.groups.forEach((g, i) => setHeader(fm, t, i, true));
  } else {
    // coloanele de grupare din stânga: în trepte, câte una pe nivel; în bloc, câmpurile grupelor
    const gw = 3;
    const lead = layout === 'stepped' ? groups.length * gw : 0;
    const blockF = layout === 'block' ? groups.map(g => t.fields.find(f => f.id === g.fid)) : [];
    const rowFields = layout === 'block' ? [...blockF, ...detailFields.filter(f => !gids.has(f.id))] : detailFields;
    const ws = columnWidths(rowFields, cols - lead);
    const ph = [];
    let x = lead;
    if (layout === 'stepped') {
      groups.forEach((g, i) => ph.push(newItem('text', { text: t.fields.find(f => f.id === g.fid).name, x: i * gw, y: 0, w: gw, h: 1, showLabel: false, vs: style({ size: '8', b: true }) })));
    }
    rowFields.forEach((f, i) => {
      const num = isNumF(f), w = ws[i];
      const gi = layout === 'block' ? groups.findIndex(g => g.fid === f.id) : -1;
      ph.push(newItem('text', { text: f.name, x, y: 0, w, h: 1, showLabel: false, vs: style({ size: '8', b: true, align: num ? 'right' : '' }) }));
      S.detail.items.push(newItem('field', {
        fid: f.id, x, y: 0, w, h: f.type === 'photo' ? 4 : 1, showLabel: false, vs: style({ size: '9', align: num ? 'right' : '', b: gi >= 0 }),
        ...(gi >= 0 ? { hideDup: true, fmt: ['date', 'datetime'].includes(ftype(f)) ? dateFmt(groups[gi].by) : '' } : {}),
      }));
      x += w;
    });
    ph.push(newItem('line', { x: 0, y: 1, w: cols, h: 0.5, showLabel: false, vs: style({ color: '#555555' }) }));
    S.pageHeader = { ...S.pageHeader, visible: true, items: ph };
    S.detail.altBg = '#f3f5f8';
    if (layout === 'tabular') fm.groups.forEach((g, i) => setHeader(fm, t, i, true));
    if (layout === 'stepped') {
      fm.groups.forEach((g, i) => {
        setHeader(fm, t, i, true);
        Object.assign(g.header.items[0], { expr: '[Grupa]', x: i * gw, w: cols - i * gw, vs: style({ size: '10', b: true }) });
      });
    }
  }

  // totalurile: în subsolul fiecărei grupe și în Subsolul raportului (+ procentul din total)
  const totals = (spec.totals || []).filter(x => !x.fid || t.fields.some(f => f.id === x.fid));
  if (totals.length) {
    const xs = totals.map(x => S.detail.items.find(i => i.kind === 'field' && i.fid === x.fid)?.x).filter(v => v != null && v > 0);
    const labW = Math.max(3, Math.min(Math.round(cols / 2), xs.length ? Math.min(...xs) : Math.round(cols / 2)));
    fm.groups.forEach((g, i) => {
      setFooter(fm, t, i, true);
      Object.assign(g.footer.items[0], { w: labW, vs: style({ b: true, size: '9' }) });
    });
    S.reportFooter.visible = true;
    S.reportFooter.items.push(newItem('text', { text: 'Total general', x: 0, y: 0, w: labW, h: 1, showLabel: false, vs: style({ b: true, size: '9' }) }));
    for (const tot of totals) {
      if (fm.groups.length) fm.groups.forEach((g, i) => addTotal(fm, t, i, { ...tot, grand: i === 0, pct: !!spec.pct }));
      else addTotal(fm, t, null, { ...tot, grand: true });
    }
  }
  return migrateForm(fm);
}

// Etichetele: câmpurile unul sub altul (primul îngroșat), codul (de bare / QR) din câmp jos sau în dreapta.
export function labelsReport(t, spec) {
  const fm = migrateForm({
    id: uid(), name: spec.name || 'Etichete', kind: 'report', page: 'labels', margins: 12, cols: 12, rowH: 5, snap: true, known: t.fields.map(f => f.id),
    labels: { preset: spec.preset || '3x7', pad: 2, order: 'rows', copies: 1 }, source: { kind: spec.source?.kind || 'table', sid: spec.source?.sid || '' }, sections: {},
    sorts: (spec.sorts || []).slice(0, 4),
  });
  const code = ['code128', 'qr'].includes(spec.code) && t.fields.some(f => f.id === spec.codeFid) ? spec.code : '';
  const fs = (spec.fids || []).map(id => t.fields.find(f => f.id === id)).filter(f => f && !['password', 'subtable', 'signature', 'gps', 'photo'].includes(f.type) && !(code && f.id === spec.codeFid));
  const w = code === 'qr' ? 8 : 12;
  const its = fs.slice(0, 6).map((f, i) => newItem('field', { fid: f.id, x: 0, y: i, w, h: 1, showLabel: false, vs: style({ size: i ? '8' : '10', b: !i }) }));
  if (code === 'qr') its.push(newItem('field', { fid: spec.codeFid, x: 8, y: 0, w: 4, h: 4, showLabel: false, code }));
  if (code === 'code128') its.push(newItem('field', { fid: spec.codeFid, x: 0, y: Math.max(its.length, 3), w: 12, h: 2, showLabel: false, code }));
  fm.sections.detail.items = its;
  return migrateForm(fm);
}

// „Raport din lista afișată” (R8.4): tabelar, cu câmpurile din listă, grupat ca lista; ordinea e a listei.
export function reportFromView(t, name = 'Lista afișată') {
  const shown = t.fields.filter(f => f.showInList && !NO_ROW.includes(f.type));
  const fids = (shown.length ? shown : t.fields.filter(f => !NO_ROW.includes(f.type)).slice(0, 6)).map(f => f.id);
  const gf = groupField(t);
  const groups = gf ? [{ fid: gf.id, by: 'value', dir: 1 }] : [];
  const totals = t.fields.filter(f => fids.includes(f.id) && isNumF(f) && f.totals?.sum).map(f => ({ fn: 'sum', fid: f.id }));
  return buildReport(t, { name, title: t.name, source: { kind: 'view' }, fids, groups, totals, layout: 'tabular', page: suggestPage(t, fids) });
}
