// Șabloane de tabele: predefinite (Cheltuieli, Inventar, Contacte, Jurnal ore, Facturi, Parole, Cărți) și
// șabloanele mele (structura unui tabel propriu, păstrată pe telefon). Un șablon = fișierul unui tabel fără date
// (formatul „colectii-tabel”, vezi serialize.js), deci se creează cu importTable.
import { normField } from './fields.js';
import { norm, uid } from './format.js';
import { F_TABLE, VERSION, exportTable } from './serialize.js';
import { buildReport, labelsReport } from './reportbuild.js';

// ---- Construcția șabloanelor predefinite
let n = 0;
const F = (name, type, o = {}) => ({ id: 'f' + (++n), name, type, showInList: true, ...o });
const choice = (values, { colors = {}, style = 'dropdown', allowNew = false, ...o } = {}) => ({
  list: { on: true, values, allowNew, multi: false },
  choice: { on: true, style, orient: 'h', cats: [], catOf: {}, colorOf: Object.fromEntries(Object.entries(colors).map(([v, c]) => [norm(v), c])) },
  ...o,
});
const tot = (o = { sum: true }) => ({ totals: { count: false, sum: false, avg: false, min: false, max: false, ...o } });
const now = { def: { mode: 'now', value: null } };
const hide = { showInList: false };
const R = '#e53935', O = '#fb8c00', Y = '#fdd835', G = '#2e7d32', LG = '#7cb342', T = '#00897b', B = '#1e56c8', LB = '#039be5', V = '#5e35b1', P = '#d81b60', GR = '#757575', BR = '#6d4c41';

function table(name, fields, extra = {}) {
  return { id: 't' + (++n), name, order: 0, fields: fields.map(f => normField(f)), ...extra };
}
// card: { numeCâmp: { sum, count… } } -> t.card.totals pe id-uri
function withCard(t, spec) {
  const totals = {};
  for (const [nm, o] of Object.entries(spec)) totals[t.fields.find(f => f.name === nm).id] = o;
  t.card = { totals };
  return t;
}
const fidOf = (t, name) => t.fields.find(f => f.name === name).id;
// rapoartele potrivite șablonului (R8.5)
function withReports(t, ...reps) { t.forms = [...(t.forms || []), ...reps]; return t; }
const file = (...tabele) => ({ format: F_TABLE, version: VERSION, saved: '', withData: false, colectie: { name: 'Șablon' }, tabele });

function build() {
  n = 0;
  const out = [];

  const ch = table('Cheltuieli', [
    F('Descriere', 'text', { required: true, listRow: '1' }),
    F('Sumă', 'currency', { required: true, listRow: '1', listAlign: 'right', ...tot() }),
    F('Data', 'date', { ...now, listRow: '2' }),
    F('Categorie', 'text', choice(['Mâncare', 'Casă', 'Transport', 'Sănătate', 'Distracție', 'Haine', 'Altele'],
      { colors: { Mâncare: O, Casă: B, Transport: LB, Sănătate: R, Distracție: V, Haine: P, Altele: GR }, allowNew: true, group: true })),
    F('Plată', 'text', choice(['Card', 'Numerar', 'Transfer'], { style: 'radio', ...hide })),
    F('Bon', 'photo', hide),
    F('Notă', 'textarea', hide),
  ]);
  withReports(ch, buildReport(ch, {
    name: 'Cheltuieli pe luni', title: 'Cheltuieli pe luni', source: { kind: 'view' }, layout: 'tabular', page: 'A4P',
    fids: ['Data', 'Descriere', 'Categorie', 'Plată', 'Sumă'].map(x => fidOf(ch, x)),
    groups: [{ fid: fidOf(ch, 'Data'), by: 'month', dir: -1 }], sorts: [{ fid: fidOf(ch, 'Data'), dir: 1 }],
    totals: [{ fn: 'sum', fid: fidOf(ch, 'Sumă') }], pct: true,
  }));
  out.push({ id: 'cheltuieli', name: 'Cheltuieli', icon: 'table', desc: 'Sume pe categorii (colorate), cu bonul ca poză; totalul pe card; raport pe luni', json: file(withCard(ch, { Sumă: { sum: true } })) });

  const inv = table('Inventar', [
    F('Obiect', 'text', { required: true, listRow: '1' }),
    F('Cantitate', 'int', { def: { mode: 'fixed', value: 1 }, listRow: '1', listAlign: 'right', suffix: 'buc.', ...tot() }),
    F('Locație', 'text', choice(['Casă', 'Garaj', 'Pivniță', 'Birou', 'Depozit'], { allowNew: true, group: true })),
    F('Preț unitar', 'currency', hide),
    F('Valoare', 'formula', { formula: '[Cantitate] * [Preț unitar]', fres: 'number', decimals: '2', suffix: 'lei', listRow: '2', listAlign: 'right', listLabel: true, ...tot() }),
    F('Cod', 'barcode', hide),
    F('Poză', 'photo', hide),
  ]);
  withReports(inv, labelsReport(inv, { name: 'Etichete cu cod', preset: '3x7', fids: ['Obiect', 'Locație'].map(x => fidOf(inv, x)), code: 'code128', codeFid: fidOf(inv, 'Cod') }));
  out.push({ id: 'inventar', name: 'Inventar', icon: 'table', desc: 'Obiecte pe locații, cu cod de bare, poză și valoarea calculată; etichete cu cod de bare', json: file(withCard(inv, { Cantitate: { sum: true }, Valoare: { sum: true, align: 'right' } })) });

  const ct = table('Contacte', [
    F('Nume', 'text', { required: true, listRow: '1' }),
    F('Telefon', 'phone', { listRow: '2' }),
    F('Grup', 'text', choice(['Familie', 'Prieteni', 'Serviciu', 'Alții'], { colors: { Familie: R, Prieteni: G, Serviciu: B, Alții: GR }, style: 'chips', tab: true, listRow: '1', listAlign: 'right' })),
    F('Email', 'email', hide),
    F('Adresă', 'textarea', hide),
    F('Zi de naștere', 'date', hide),
    F('Vârsta', 'formula', { formula: 'IF(ISEMPTY([Zi de naștere]); ""; AGE([Zi de naștere]))', fres: 'number', suffix: 'ani', ...hide }),
    F('Notă', 'textarea', hide),
  ]);
  out.push({ id: 'contacte', name: 'Contacte', icon: 'table', desc: 'Persoane pe taburi (Familie, Prieteni, Serviciu), cu vârsta calculată', json: file(withCard(ct, { Nume: { count: true } })) });

  const jo = table('Jurnal ore', [
    F('Activitate', 'text', { required: true, listRow: '1' }),
    F('Proiect', 'text', choice(['Proiect 1', 'Proiect 2'], { allowNew: true, group: true })),
    F('Început', 'datetime', { ...now, listRow: '2' }),
    F('Sfârșit', 'datetime', hide),
    F('Ore', 'formula', { formula: 'IF(ISEMPTY([Sfârșit]); ""; ROUND(([Sfârșit] - [Început]) * 24; 2))', fres: 'number', decimals: '2', suffix: 'h', listRow: '1', listAlign: 'right', ...tot() }),
    F('Facturat', 'bool', { listRow: '2', listAlign: 'right', listLabel: true }),
  ]);
  out.push({ id: 'jurnal', name: 'Jurnal ore', icon: 'table', desc: 'Ore lucrate pe proiecte: începutul se pune singur, orele se calculează', json: file(withCard(jo, { Ore: { sum: true } })) });

  // Facturi cu liniile ca subtabel
  const fc = table('Facturi', []);
  const ln = table('Linii factură', [
    F('Produs', 'text', { required: true }),
    F('Cantitate', 'decimal', { def: { mode: 'fixed', value: 1 } }),
    F('Preț', 'currency', {}),
    F('Valoare', 'formula', { formula: '[Cantitate] * [Preț]', fres: 'number', decimals: '2', suffix: 'lei', ...tot() }),
  ], { parentTid: fc.id, link: [] });
  fc.fields = [
    F('Nr', 'autonumber', { listRow: '2', listLabel: true }),
    F('Client', 'text', { required: true, listRow: '1' }),
    F('Data', 'date', { ...now, listRow: '2', listAlign: 'center' }),
    F('Stare', 'text', choice(['Emisă', 'Plătită', 'Anulată'], { colors: { Emisă: O, Plătită: G, Anulată: GR }, style: 'radio', tab: true, listRow: '2', listAlign: 'right' })),
    F('Linii', 'subtable', { sub: { tid: ln.id, cols: [] }, ...hide }),
    F('Total', 'formula', { formula: 'SUM([Linii.Valoare])', fres: 'number', decimals: '2', suffix: 'lei', listRow: '1', listAlign: 'right', ...tot() }),
  ].map(f => normField(f));
  withReports(fc, buildReport(fc, {
    name: 'Factura', title: 'Factură', source: { kind: 'record' }, layout: 'columnar', page: 'A4P',
    fids: ['Nr', 'Client', 'Data', 'Stare', 'Linii', 'Total'].map(x => fidOf(fc, x)),
  }));
  out.push({ id: 'facturi', name: 'Facturi', icon: 'table', desc: 'Facturi cu liniile într-un subtabel; totalul se calculează din linii; fișa facturii ca PDF', json: file(withCard(fc, { Total: { sum: true } }), ln) });

  const pw = table('Parole', [
    F('Serviciu', 'text', { required: true, listRow: '1' }),
    F('Utilizator', 'text', { listRow: '2' }),
    F('Parolă', 'password', hide),
    F('Categorie', 'text', choice(['Email', 'Bancă', 'Social', 'Cumpărături', 'Serviciu', 'Altele'],
      { colors: { Email: B, Bancă: G, Social: LB, Cumpărături: O, Serviciu: V, Altele: GR }, allowNew: true, group: true })),
    F('Link', 'url', hide),
    F('Notă', 'textarea', hide),
  ]);
  out.push({ id: 'parole', name: 'Parole', icon: 'lock', desc: 'Conturi cu parola criptată (parola principală a colecției)', json: file(pw) });

  const bk = table('Cărți', [
    F('Titlu', 'text', { required: true, listRow: '1' }),
    F('Autor', 'text', { suggest: true, listRow: '2' }),
    F('Stare', 'text', choice(['De citit', 'Citesc', 'Citită'], { colors: { 'De citit': GR, Citesc: O, Citită: G }, style: 'chips', tab: true, listRow: '1', listAlign: 'right' })),
    F('Nota mea', 'int', { min: '1', max: '5', suffix: '/ 5', ...hide }),
    F('An', 'int', hide),
    F('Copertă', 'photo', hide),
    F('Notițe', 'textarea', hide),
  ]);
  out.push({ id: 'carti', name: 'Cărți', icon: 'table', desc: 'Biblioteca personală pe taburi: de citit, citesc, citite', json: file(withCard(bk, { Titlu: { count: true } })) });
  return out;
}

export const PREDEFINED = build();

// ---- Șabloanele mele (pe telefon)
const LS = 'colectii.sabloane';
export function myTemplates() {
  try { const a = JSON.parse(localStorage.getItem(LS) || '[]'); return Array.isArray(a) ? a.filter(x => x?.json?.format === F_TABLE) : []; } catch { return []; }
}
const saveMine = a => localStorage.setItem(LS, JSON.stringify(a));

// Structura tabelului (cu subtabelele) devine șablon. -> șablonul
export async function saveAsTemplate(t, name) {
  const { json } = await exportTable(t, { data: false });
  delete json.colectie.crypto;
  json.colectie = { name: json.colectie.name };
  const tpl = { id: uid(), name, saved: Date.now(), json };
  saveMine([...myTemplates().filter(x => x.name !== name), tpl]);
  return tpl;
}
export function deleteTemplate(id) { saveMine(myTemplates().filter(x => x.id !== id)); }

// Copia JSON a șablonului, cu numele tabelului principal schimbat.
export function templateJson(tpl, name) {
  const j = structuredClone(tpl.json);
  if (name) j.tabele[0].name = name;
  return j;
}
