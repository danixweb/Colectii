// Export și partajare: CSV, Excel (.xlsx), PDF (prin tipărire), text pentru WhatsApp.
import { h, toast, download, modal, sheet, confirmBox } from './ui.js';
import { show, getVal, isEmpty, computeTotals, can, mapsUrl, groupField, groupRows, ftype, subTable, childRows } from './fields.js';
import { subCols } from './subtable.js';
import { cardLayout, totalRows, isCheckbox } from './layout.js';
import { fmtDate, fmtDateTime, safeFileName, todayISO, nowTime } from './format.js';
import * as db from './db.js';
import { relId, relFields, relSources } from './related.js';
import { isReport, migrateForm } from './sections.js';

const MEDIA = ['photo', 'signature'];
const dataFields = t => t.fields.filter(f => !MEDIA.includes(f.type));
// Subtabelele bifate la export: [{ f, ct, fields, rows }] – înregistrările copil ale rândurilor exportate,
// cu o primă coloană care arată înregistrarea master (valoarea primului câmp ales).
function subSections(t, rows, fs) {
  const out = [];
  const titleF = fs.find(f => f.type !== 'subtable' && !f.rel) || dataFields(t).find(f => f.type !== 'subtable');
  for (const f of fs.filter(x => x.type === 'subtable')) {
    const ct = subTable(f.sub.tid);
    if (!ct) continue;
    const masterOf = new Map(), crows = [];
    for (const r of rows) for (const c of childRows(f, r) || []) { masterOf.set(c.id, r); crows.push(c); }
    const mcol = {
      id: '_master', name: titleF ? titleF.name : t.name, type: 'text', totals: {},
      relGet: c => { const m = masterOf.get(c.id); return m && titleF ? show(titleF, getVal(t, m, titleF)) : ''; },
    };
    out.push({ f, ct, rows: crows, fields: [mcol, ...dataFields(ct).filter(x => x.type !== 'subtable')] });
  }
  return out;
}
// Rândurile din subtabele ale unei înregistrări, pentru textul partajat (indentate sub înregistrare).
function subLines(t, r, fs, indent) {
  const out = [];
  for (const f of fs.filter(x => x.type === 'subtable')) {
    const ct = subTable(f.sub.tid);
    const kids = ct ? childRows(f, r) || [] : [];
    if (!kids.length) continue;
    const cols = subCols(f, ct);
    out.push(`${indent}_${f.name}:_`);
    kids.forEach((c, i) => out.push(`${indent}  ${i + 1}) ` + (cols.map(x => show(x, getVal(ct, c, x))).filter(Boolean).join(' · ') || '(gol)')));
  }
  return out;
}
const stamp = () => fmtDate(todayISO()) + ' ' + nowTime();

// Ce câmpuri intră în partajare, tipărire, PDF și Excel:
// - șablonul salvat (ultima alegere din „Alege câmpurile…”, păstrată în tabel și în fișierul de structură);
// - cele vizibile în listă (cu valorile asociate afișate în listă);
// - toate câmpurile;
// - „Alege câmpurile…”: dialog cu bife, inclusiv valori asociate din tabelele sursă; alegerea devine șablonul.
// Rezultatul: câmpurile în ordinea tabelului, fiecare valoare asociată imediat după câmpul ei.
export async function pickFields(t, title) {
  const all = dataFields(t);
  const visIds = [...all.filter(f => f.showInList).map(f => f.id),
    ...t.fields.filter(f => f.showInList && f.lookup?.on).flatMap(f => (f.lookup.show || []).map(s => relId(f.id, s)))];
  const tpl = await templateFields(t);
  const names = fs => { const s = fs.map(f => f.name).join(', '); return s.length > 70 ? s.slice(0, 68) + '…' : s; };
  const it = await sheet(title, [
    tpl ? { label: `Șablonul salvat: ${names(tpl)}`, icon: 'check', value: 'tpl' } : null,
    visIds.length ? { label: `Câmpurile vizibile în listă (${visIds.length})`, icon: 'table', value: 'vis' } : null,
    { label: `Toate câmpurile (${all.length})`, icon: 'design', value: 'all' },
    { label: tpl ? 'Modifică șablonul…' : 'Alege câmpurile…', icon: 'pen', value: 'pick' },
    tpl ? { label: 'Șterge șablonul', icon: 'trash', value: 'del', danger: true } : null,
  ]);
  if (!it) return null;
  if (it.value === 'del') {
    if (!(await confirmBox(`Ștergi șablonul salvat (${names(tpl)})?`, 'Șterge', true))) return pickFields(t, title);
    delete t.shareTpl;
    await db.saveTabel(t);
    toast('Șablonul a fost șters');
    return pickFields(t, title);
  }
  if (it.value === 'tpl') return tpl;
  if (it.value === 'vis') return orderedFields(t, visIds);
  if (it.value === 'all') return all;
  const ids = await chooseFields(t, tpl ? tpl.map(f => f.id) : visIds.length ? visIds : all.map(f => f.id), title);
  if (!ids) return null;
  t.shareTpl = ids;
  await db.saveTabel(t);
  toast('Șablonul a fost salvat');
  return orderedFields(t, ids);
}

// Câmpurile șablonului salvat (fără cele care între timp au dispărut); null dacă nu există șablon.
async function templateFields(t) {
  if (!Array.isArray(t.shareTpl) || !t.shareTpl.length) return null;
  const fs = await orderedFields(t, t.shareTpl);
  return fs.length ? fs : null;
}

async function orderedFields(t, ids) {
  const want = new Set(ids);
  const rel = await relFields(t, ids);
  const out = [];
  for (const f of dataFields(t)) {
    if (want.has(f.id)) out.push(f);
    for (const vf of rel.values()) if (vf.rel.fid === f.id) out.push(vf);
  }
  return out;
}

// Dialog cu toate câmpurile de bifat; sub fiecare câmp „din alt tabel”, câmpurile tabelului sursă (valori asociate).
async function chooseFields(t, presetIds, title) {
  const on = new Set(presetIds);
  const sources = await relSources(t);
  const rows = []; // [{ id, box }]
  const row = (id, label, extra, sub) => {
    const box = h('input', { type: 'checkbox', class: 'cbox', checked: on.has(id) });
    rows.push({ id, box });
    return h('label', { class: 'pickrow' + (sub ? ' sub' : '') }, box, h('span', { class: 'grow' }, label), extra);
  };
  const list = [];
  for (const f of dataFields(t)) {
    list.push(row(f.id, f.name, f.showInList ? h('span', { class: 'muted small' }, 'în listă') : null));
    const src = sources.find(s => s.f.id === f.id);
    if (src) for (const x of src.fields) list.push(row(relId(f.id, x.id), `↳ ${x.name}`, h('span', { class: 'muted small' }, src.st.name), true));
  }
  const setAll = v => rows.forEach(r => { r.box.checked = v; });
  const v = await modal({
    title,
    body: h('div', { class: 'stack' },
      h('div', { class: 'pickall' },
        h('button', { type: 'button', class: 'btn', onclick: () => setAll(true) }, 'Toate'),
        h('button', { type: 'button', class: 'btn', onclick: () => setAll(false) }, 'Niciunul')),
      h('div', { class: 'fieldpick' }, list),
      h('p', { class: 'muted small' }, 'Alegerea se păstrează ca șablon pentru partajare, tipărire, PDF și Excel, până o modifici.')),
    buttons: [
      { label: 'Renunță', value: null },
      {
        label: 'OK', cls: 'primary',
        check: () => { if (rows.some(r => r.box.checked)) return true; toast('Bifează cel puțin un câmp', 'err'); return false; },
        value: () => rows.filter(r => r.box.checked).map(r => r.id),
      },
    ],
  });
  return v || null;
}

// ================= CSV (pentru Excel în română: separator „;”, virgulă zecimală, BOM UTF-8) =================
function plainNum(f, v) {
  const n = Number(v);
  if (isNaN(n)) return String(v);
  const dec = f.type === 'currency' && f.decimals === '' ? 2 : f.decimals;
  const s = dec === '' || dec == null || f.type === 'int' || f.type === 'autonumber' ? String(n) : n.toFixed(+dec);
  return s.replace('.', ',');
}

function plainText(f, v) {
  if (isEmpty(v)) return '';
  switch (ftype(f)) {
    case 'int': case 'decimal': case 'currency': case 'formula': case 'autonumber': return plainNum(f, v);
    case 'date': return fmtDate(v);
    case 'datetime': return fmtDateTime(v);
    case 'bool': return v ? 'Da' : 'Nu';
    default: return Array.isArray(v) ? v.join(', ') : String(v);
  }
}

export function toCsv(t, rows) {
  const esc = s => (/[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const fs = dataFields(t).filter(f => f.type !== 'subtable');
  const lines = [fs.map(f => esc(f.name)).join(';')];
  for (const r of rows) lines.push(fs.map(f => esc(plainText(f, getVal(t, r, f)))).join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function exportCsv(t, rows) {
  return deliverFile(new Blob([toCsv(t, rows)], { type: 'text/csv;charset=utf-8' }), safeFileName(t.name) + '.csv', t.name);
}

// ================= Excel (.xlsx) – generat local, fără bibliotecă =================
const xmlEsc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function colName(i) {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

// Dată ISO -> număr de serie Excel (zile de la 30.12.1899, fracțiunea = ora).
function serial(iso) {
  const [d, tm] = String(iso).split('T');
  const [y, m, dd] = d.split('-').map(Number);
  let v = (Date.UTC(y, m - 1, dd) - Date.UTC(1899, 11, 30)) / 864e5;
  if (tm) v += timeFrac(tm);
  return v;
}
function timeFrac(tm) {
  const [hh, mm, ss] = tm.split(':').map(Number);
  return ((hh || 0) * 3600 + (mm || 0) * 60 + (ss || 0)) / 86400;
}

function numFormat(f) {
  const dec = f.type === 'currency' && f.decimals === '' ? 2 : f.decimals;
  const d = dec === '' || dec == null ? '' : +dec > 0 ? '.' + '0'.repeat(+dec) : '';
  switch (ftype(f)) {
    case 'autonumber': return '0';
    case 'int': return '#,##0';
    case 'decimal': case 'formula': return d ? '#,##0' + d : 'General';
    case 'currency': return `#,##0${d || ''} "${(f.currency || 'lei').replace(/"/g, '')}"`;
    case 'date': return 'dd.mm.yyyy';
    case 'datetime': return 'dd.mm.yyyy hh:mm';
    case 'time': return 'hh:mm';
    default: return null;
  }
}

// Celula pentru o valoare: {t: 'n'|'s', v, len} (len = lățimea aproximativă afișată).
function xCell(f, v) {
  if (isEmpty(v)) return null;
  switch (ftype(f)) {
    case 'int': case 'decimal': case 'currency': case 'formula': case 'autonumber': {
      const n = Number(v);
      return isNaN(n) ? { t: 's', v: String(v), len: String(v).length } : { t: 'n', v: n, len: show(f, n).length };
    }
    case 'date': return { t: 'n', v: serial(v), len: 10 };
    case 'datetime': return { t: 'n', v: serial(v), len: 16 };
    case 'time': return { t: 'n', v: timeFrac(String(v)), len: 5 };
    default: { const s = plainText(f, v); return { t: 's', v: s, len: Math.min(s.length, 60) }; }
  }
}

const TOTAL_KINDS = [
  ['sum', 'Total', 109], ['avg', 'Medie', 101], ['count', 'Nr.', 103], ['min', 'Min', 105], ['max', 'Max', 104],
];

// fmts: formatele numerice, comune tuturor foilor din fișier (stilurile se construiesc o singură dată)
function buildSheet(t, rows, fs = dataFields(t), fmts = []) {
  // stiluri: 0 implicit, 1 antet, 2 total (aldin), apoi câte unul per format numeric
  const fieldStyle = {};
  for (const f of fs) {
    const nf = numFormat(f);
    if (!nf) continue;
    let k = fmts.indexOf(nf);
    if (k < 0) { fmts.push(nf); k = fmts.length - 1; }
    fieldStyle[f.id] = 3 + k;
  }
  const widths = fs.map(f => Math.max(8, f.name.length + 3));
  const out = [];
  const cell = (ref, c, s) => {
    const st = s ? ` s="${s}"` : '';
    if (c.f) return `<c r="${ref}"${st}><f>${xmlEsc(c.f)}</f></c>`;
    if (c.t === 'n') return `<c r="${ref}"${st}><v>${c.v}</v></c>`;
    return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(c.v)}</t></is></c>`;
  };
  out.push(`<row r="1">${fs.map((f, i) => cell(colName(i) + 1, { t: 's', v: f.name }, 1)).join('')}</row>`);
  rows.forEach((r, k) => {
    const n = k + 2;
    const cs = [];
    fs.forEach((f, i) => {
      const c = xCell(f, getVal(t, r, f));
      if (!c) return;
      widths[i] = Math.max(widths[i], Math.min(c.len + 2, 60));
      cs.push(cell(colName(i) + n, c, c.t === 'n' ? fieldStyle[f.id] : 0));
    });
    out.push(`<row r="${n}">${cs.join('')}</row>`);
  });
  // rânduri de totaluri cu formule SUBTOTAL (se recalculează dacă se filtrează în Excel)
  const last = rows.length + 1;
  let n = last + 1;
  if (rows.length) {
    for (const [key, label, fn] of TOTAL_KINDS) {
      const cols = fs.map((f, i) => [f, i]).filter(([f]) => f.totals?.[key]
        && (key === 'count' || (['sum', 'avg'].includes(key) ? can.sumavg(ftype(f)) : can.minmaxTotal(ftype(f)))));
      if (!cols.length) continue;
      n++;
      const cs = [];
      if (!cols.some(([, i]) => i === 0)) cs.push(cell('A' + n, { t: 's', v: label }, 2));
      for (const [f, i] of cols) {
        const rng = `${colName(i)}2:${colName(i)}${last}`;
        const formula = key === 'count' && f.type === 'bool' ? `COUNTIF(${rng},"Da")` : `SUBTOTAL(${fn},${rng})`;
        const st = key === 'count' ? 2 : fieldStyle[f.id] || 2;
        cs.push(cell(colName(i) + n, { f: formula }, st));
      }
      out.push(`<row r="${n}">${cs.join('')}</row>`);
    }
  }
  const lastCol = colName(Math.max(fs.length - 1, 0));
  const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${out.join('')}</sheetData>`
    + (rows.length ? `<autoFilter ref="A1:${lastCol}${last}"/>` : '')
    + '</worksheet>';
  return { sheetXml, filterRef: rows.length ? `A1:${lastCol}${last}` : null };
}

function stylesOf(fmts) {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + (fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((f, k) => `<numFmt numFmtId="${164 + k}" formatCode="${xmlEsc(f)}"/>`).join('')}</numFmts>` : '')
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFDDE5F0"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${3 + fmts.length}">`
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + fmts.map((f, k) => `<xf numFmtId="${164 + k}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')
    + '</cellXfs></styleSheet>';
}

const absRef = ref => ref.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2'); // A1:F9 -> $A$1:$F$9

// O foaie pentru tabel și câte una pentru fiecare subtabel bifat.
export function toXlsx(t, rows, fs) {
  fs = fs || dataFields(t);
  const fmts = [];
  const used = [];
  const nameOf = s => {
    let n = (s.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Tabel').slice(0, 31);
    for (let k = 2; used.includes(n.toLowerCase()); k++) n = n.slice(0, 27) + ' (' + k + ')';
    used.push(n.toLowerCase());
    return n;
  };
  const sheets = [{ name: nameOf(t.name), ...buildSheet(t, rows, fs, fmts) }];
  for (const s of subSections(t, rows, fs)) sheets.push({ name: nameOf(s.ct.name), ...buildSheet(s.ct, s.rows, s.fields, fmts) });
  const stylesXml = stylesOf(fmts);
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '</Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`
      + (sheets.some(s => s.filterRef) ? `<definedNames>${sheets.map((s, i) => (s.filterRef ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlEsc(s.name).replace(/'/g, "''")}'!${absRef(s.filterRef)}</definedName>` : '')).join('')}</definedNames>` : '')
      + '<calcPr calcId="0" fullCalcOnLoad="1"/>'
      + '</workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + '</Relationships>'],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s.sheetXml]),
    ['xl/styles.xml', stylesXml],
  ];
  return new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export async function exportXlsx(t, rows) {
  const fs = await pickFields(t, 'Coloane în Excel');
  if (!fs) return;
  return deliverFile(toXlsx(t, rows, fs), safeFileName(t.name) + '.xlsx', t.name);
}

// ---- ZIP minimal (fără compresie)
let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function zip(files) {
  const enc = new TextEncoder();
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nb = enc.encode(name), data = enc.encode(content), crc = crc32(data);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true);
    loc.setUint16(8, 0, true); loc.setUint16(10, dosTime, true); loc.setUint16(12, dosDate, true);
    loc.setUint32(14, crc, true); loc.setUint32(18, data.length, true); loc.setUint32(22, data.length, true);
    loc.setUint16(26, nb.length, true); loc.setUint16(28, 0, true);
    parts.push(loc.buffer, nb, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true); cen.setUint16(12, dosTime, true); cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, nb.length, true); cen.setUint32(42, offset, true);
    central.push(cen.buffer, nb);
    offset += 30 + nb.length + data.length;
  }
  const cenSize = central.reduce((s, p) => s + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer]);
}

// ================= PDF (pagină de tipărire; pe telefon: „Salvează ca PDF”) =================
// Tipărirea folosește aceleași pagini ca PDF-ul (imaginile separate se suprapun la locul lor).
export async function printList(t, rows, desc) {
  const r = await listPages(t, rows, desc);
  if (r) printPages(r.pages);
}

// Paginile (JPEG + imaginile lor) puse în pagina de tipărit, câte una pe foaie A4.
export function printPages(pages) {
  const land = pages[0] && pages[0].w > pages[0].h;
  const url = b => URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }));
  const urls = [];
  const page = h('div', { id: 'print', class: 'pp' }, pages.map(p => {
    const [pw, ph] = p.w > p.h ? [297, 210] : [210, 297];
    const u = url(p.bytes); urls.push(u);
    return h('div', { class: 'pp-page', style: `width:${pw}mm;height:${ph}mm` },
      h('img', { src: u, alt: '', style: 'width:100%;height:100%' }),
      (p.images || []).map(m => { const v = url(m.bytes); urls.push(v); return h('img', { src: v, alt: '', style: `position:absolute;left:${m.x}mm;top:${m.y}mm;width:${m.w}mm;height:${m.h}mm` }); }));
  }));
  const pageStyle = h('style', {}, `@page { size: A4 ${land ? 'landscape' : 'portrait'}; margin: 0; }`);
  document.body.append(page, pageStyle);
  document.body.classList.add('printing');
  const cleanup = () => { page.remove(); pageStyle.remove(); urls.forEach(u => URL.revokeObjectURL(u)); document.body.classList.remove('printing'); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  // tipărirea pornește după ce s-au încărcat imaginile paginilor
  Promise.all([...page.querySelectorAll('img')].map(i => (i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })))).then(() => setTimeout(() => {
    window.print();
    setTimeout(() => document.addEventListener('pointerdown', cleanup, { once: true }), 500);
  }, 50));
}

// ================= PDF generat în aplicație =================
// Paginile PDF-ului listei (câmpurile alese de utilizator). -> { pages, landscape } sau null
async function listPages(t, rows, desc) {
  const fs = await pickFields(t, 'Câmpuri în PDF');
  if (!fs) return null;
  toast('Se creează paginile…');
  const { listPdfPages } = await import('./pdf.js');
  const meta = [`${rows.length} înregistrări`, desc].filter(Boolean).join(' · ');
  return listPdfPages(t, rows, fs, { title: t.name, meta, footer: `${t.name} · generat ${stamp()}`, subs: subSections(t, rows, fs) });
}
export async function exportPdf(t, rows, desc) {
  const r = await listPages(t, rows, desc);
  if (!r) return;
  const { buildPdf } = await import('./pdf.js');
  return deliverFile(buildPdf(r.pages, r.landscape, t.name), safeFileName(t.name) + '.pdf', t.name, r.pages);
}

// Fișele înregistrărilor (câte una, de la pagină nouă), după o machetă de tipărire sau așezate automat.
export async function exportSheets(t, rows) {
  // doar rapoartele „o fișă pe înregistrare” (celelalte se deschid din „Rapoarte…”)
  const prints = (t.forms || []).filter(isReport).filter(f => migrateForm(f).source.kind === 'record');
  let pf = prints[0] || null;
  if (prints.length > 1) {
    const it = await sheet('Fișe PDF – macheta', prints.map(x => ({ label: x.name, icon: 'save', value: x })));
    if (!it) return;
    pf = it.value;
  }
  toast(rows.length === 1 ? 'Se creează fișa…' : `Se creează ${rows.length} fișe…`);
  const { renderSheets, newPrintForm } = await import('./sheetpdf.js');
  const { buildPdf } = await import('./pdf.js');
  const r = await renderSheets(t, rows, pf || newPrintForm('Fișă', t, 2), { title: t.name });
  return deliverFile(buildPdf(r.pages, r.landscape, t.name), safeFileName(t.name + (rows.length === 1 ? ' - fișă' : ' - fișe')) + '.pdf', t.name, r.pages);
}

// Fișier gata: pe telefon se poate trimite (WhatsApp, e-mail…) sau salva; altfel se descarcă.
// Alegerea dintr-un meniu dă și „atingerea” de care are nevoie partajarea după o operație mai lungă.
// pages: paginile unui PDF generat în aplicație – apare și „Tipărește” (aceleași pagini).
export async function deliverFile(blob, name, title, pages = null) {
  const file = new File([blob], name, { type: blob.type });
  let canShare = false;
  try { canShare = !!navigator.canShare?.({ files: [file] }); } catch { /* fără partajare de fișiere */ }
  if (!canShare && !pages) { download(name, blob); toast(`Fișier salvat: ${name}`); return; }
  await sheet(name, [
    pages ? { label: 'Tipărește', icon: 'save', run: () => printPages(pages) } : null,
    canShare && {
      label: 'Trimite (WhatsApp, e-mail…)', icon: 'share',
      run: async () => {
        try { await navigator.share({ files: [file], title }); }
        catch (e) { if (e.name !== 'AbortError') { download(name, blob); toast(`Fișier salvat: ${name}`); } }
      },
    },
    { label: 'Salvează pe telefon', icon: 'download', run: () => { download(name, blob); toast(`Fișier salvat: ${name}`); } },
  ]);
}

// ================= Text pentru WhatsApp =================
const waLine = (f, v) => {
  if (f.type === 'gps') return mapsUrl(v);
  return show(f, v);
};

// Ca în listă: aceleași rânduri ca în cardurile listei (primul rând îngroșat), valorile de pe un rând
// în ordinea stânga · centru · dreapta, subtitlurile grupurilor și totalurile așezate ca în subsol.
// fields: câmpurile alese; cele din listă păstrează așezarea, celelalte urmează câte unul pe rând („Nume: valoare”).
export function waLayoutText(t, rows, desc, fields = null) {
  const gf = groupField(t);
  const want = fields ? new Set(fields.map(f => f.id)) : null;
  let layout = cardLayout(t, (fields || []).filter(f => f.rel)); // valorile asociate cu rând ales: la locul lor
  if (want) {
    layout = layout.map(row => row.filter(it => want.has(it.f.id))).filter(row => row.length);
    const placed = new Set(layout.flat().map(it => it.f.id));
    for (const f of fields) {
      if (placed.has(f.id) || f.id === gf?.id) continue; // câmpul grupat apare în subtitlu
      const item = [{ f, align: 'left', label: layout.length > 0 }];
      // valoare asociată: rândul ei vine imediat după rândul câmpului „din alt tabel” (sau după asociatele lui deja puse)
      const at = f.rel ? layout.findLastIndex(row => row.some(it => it.f.id === f.rel.fid || it.f.rel?.fid === f.rel.fid)) : -1;
      if (at >= 0) layout.splice(at + 1, 0, item); else layout.push(item);
      placed.add(f.id);
    }
  }
  const out = [`*${t.name}*`, `_${rows.length} înregistrări${desc ? ' · ' + desc : ''}_`];
  const cell = (r, it, bold) => {
    const f = it.f, v = getVal(t, r, f);
    let s;
    if (isCheckbox(f)) s = v === true ? '☑' : '☐';
    else if (isEmpty(v)) return null;
    else s = waLine(f, v);
    if (bold && f.type !== 'gps') s = `*${s}*`;
    return it.label ? `${f.name}: ${s}` : s;
  };
  const rec = (r, n) => {
    const lines = layout.map((row, i) => row.map(it => cell(r, it, i === 0)).filter(Boolean).join('  ·  ')).filter(Boolean);
    if (!lines.length) lines.push('(gol)');
    out.push(`${n}. ${lines[0]}` + lines.slice(1).map(l => '\n     ' + l).join('') + subLines(t, r, fields || [], '     ').map(l => '\n' + l).join(''));
  };
  const groups = gf ? groupRows(t, rows, gf) : null;
  let n = 0;
  if (groups) for (const g of groups) {
    out.push('', `*━━ ${g.label || '(fără valoare)'} (${g.rows.length}) ━━*`);
    g.rows.forEach(r => rec(r, ++n));
  }
  else { out.push(''); rows.forEach(r => rec(r, ++n)); }
  const tot = computeTotals(t, rows).filter(x => !want || want.has(x.field.id));
  if (tot.length) {
    out.push('', '*Totaluri*');
    for (const line of totalRows(tot))
      out.push(line.map(({ x }) => `${x.field.name}: ${x.items.map(([k, v]) => `${k} *${v}*`).join(', ')}`).join('  ·  '));
  }
  return out.join('\n');
}

export async function shareList(t, rows, desc) {
  const fs = await pickFields(t, 'Câmpuri în mesaj');
  if (!fs) return;
  return shareText(waLayoutText(t, rows, desc, fs), t.name);
}

export function shareRecord(t, rec) {
  const out = [`*${t.name}*`, ''];
  for (const f of dataFields(t)) {
    const v = getVal(t, rec, f);
    if (isEmpty(v)) continue;
    if (f.type === 'subtable') { if (v) out.push(...subLines(t, rec, [f], '')); continue; }
    out.push(f.type === 'textarea' ? `*${f.name}:*\n${show(f, v)}` : `*${f.name}:* ${waLine(f, v)}`);
  }
  return shareText(out.join('\n'), t.name);
}

export async function shareText(text, title) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Textul a fost copiat – lipește-l în WhatsApp');
  } catch {
    const ta = h('textarea', { rows: 12, readonly: true }, text);
    modal({ title: title || 'Text', body: h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Selectează și copiază textul:'), ta),
      buttons: [{ label: 'Închide', value: true, cls: 'primary' }] });
    setTimeout(() => ta.select(), 80);
  }
}
