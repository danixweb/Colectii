// Setările colecției (nume, culoarea cardului, parola principală) și setările tabelului (nume, totalurile
// afișate pe cardul tabelului din ecranul colecției).
import * as db from './db.js';
import { h, icon, modal, toast, swRow, fieldRow, switchEl } from './ui.js';
import { VALUE_COLORS, inkOn, can, ftype, computeTotals } from './fields.js';
import { ALIGNS, renderTotals } from './layout.js';
import { changeMaster, isUnlocked, lock, setupBio } from './crypto.js';
import { bioEnabled, bioSupported } from './biometric.js';
import { loadSubs } from './subtable.js';
import { lastBackup, fmtWhen } from './backup.js';

// Paleta cardurilor (culori închise, potrivite cu tema întunecată; textul se alege automat).
export const CARD_COLORS = [
  ['#1f4e8c', 'Albastru'], ['#0b6e75', 'Turcoaz'], ['#2e6b30', 'Verde'], ['#6b7b1e', 'Oliv'], ['#9a6a00', 'Muștar'],
  ['#a2471b', 'Portocaliu'], ['#9b2c2c', 'Roșu'], ['#8a1f5c', 'Vișiniu'], ['#5b3a96', 'Violet'], ['#4a4f5c', 'Gri'],
  ...VALUE_COLORS.filter(([c]) => ['#fdd835', '#7cb342', '#039be5', '#d81b60'].includes(c)),
];
export const cardStyle = color => (color ? `--cc: ${color}; --ci: ${inkOn(color)}` : null);

function swatches(cur, onPick) {
  const wrap = h('div', { class: 'swatches' });
  const draw = () => wrap.replaceChildren(
    ...CARD_COLORS.map(([c, n]) => h('button', {
      type: 'button', class: 'swatch' + (c === cur ? ' on' : ''), style: `--pc: ${c}; --pi: ${inkOn(c)}`, 'aria-label': n, title: n,
      onclick: () => { cur = c; onPick(c); draw(); },
    }, c === cur ? icon('check') : null)),
    h('button', { type: 'button', class: 'btn ghost sm swatch-none' + (cur ? '' : ' on'), onclick: () => { cur = ''; onPick(''); draw(); } }, 'Fără culoare'));
  draw();
  return wrap;
}

// ---- Setările colecției. -> true dacă s-a salvat
export async function collectionSettings(c) {
  const d = { name: c.name, color: c.color || '' };
  const name = h('input', { type: 'text', value: d.name, oninput: e => { d.name = e.target.value; } });
  const preview = h('div', { class: 'colcard preview', style: cardStyle(d.color) }, h('div', { class: 'cc-ttl' }, d.name || 'Colecție'), h('div', { class: 'cc-sub' }, 'Previzualizare'));
  name.addEventListener('input', () => { preview.firstChild.textContent = d.name || 'Colecție'; });
  const pick = swatches(d.color, col => { d.color = col; preview.style.cssText = cardStyle(col) || ''; });
  const pw = h('div', { class: 'stack' });
  const drawPw = () => pw.replaceChildren(...[
    c.crypto
      ? h('p', { class: 'muted small' }, isUnlocked(c.id) ? 'Parola principală este setată. Colecția este deblocată acum.' : 'Parola principală este setată.')
      : h('p', { class: 'muted small' }, 'Parola principală se setează la prima folosire a unui câmp Parolă.'),
    c.crypto ? h('div', { class: 'row-btns' },
      h('button', { type: 'button', class: 'btn ghost sm', onclick: async () => { await changeMaster(c.id); drawPw(); } }, 'Schimbă parola principală…'),
      bioSupported() ? h('button', { type: 'button', class: 'btn ghost sm', onclick: async () => { await setupBio(c.id); drawPw(); } },
        bioEnabled(c.id) ? 'Oprește amprenta / Face ID' : 'Amprentă / Face ID…') : null,
      isUnlocked(c.id) ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { lock(c.id); toast('Parolele sunt blocate'); drawPw(); } }, 'Blochează acum') : null) : null,
  ].filter(Boolean));
  drawPw();
  const lb = lastBackup(c.id);
  const ok = await modal({
    title: 'Setările colecției',
    body: h('div', { class: 'stack settings' },
      fieldRow('Nume', name),
      h('div', { class: 'frow' }, h('label', { class: 'flabel' }, 'Culoarea cardului'), preview, pick),
      h('div', { class: 'frow' }, h('label', { class: 'flabel' }, 'Parola principală (câmpurile Parolă)'), pw),
      h('p', { class: 'muted small' }, lb ? `Ultima copie în Google Drive: ${fmtWhen(lb)}.` : 'Nicio copie în Google Drive încă.')),
    buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, {
      label: 'Salvează', value: true, cls: 'primary',
      check: () => { if (d.name.trim()) return true; toast('Scrie numele colecției', 'err'); return false; },
    }],
  });
  if (!ok) return false;
  const cur = await db.getColectie(c.id); // parola principală se poate fi schimbat între timp
  cur.name = d.name.trim();
  if (d.color) cur.color = d.color; else delete cur.color;
  await db.saveColectie(cur);
  Object.assign(c, cur);
  toast('Setările colecției au fost salvate');
  return true;
}

// ---- Totalurile de pe cardul tabelului: t.card = { totals: { idCâmp: { count, sum, avg, min, max, align, newRow } } }
const AGG = [['count', 'Nr.'], ['sum', 'Total'], ['avg', 'Medie'], ['min', 'Min'], ['max', 'Max']];
const aggsFor = f => AGG.filter(([k]) => k === 'count' || ((k === 'sum' || k === 'avg') ? can.sumavg(ftype(f)) : can.minmaxTotal(ftype(f))));
const cardFields = t => t.fields.filter(f => !['photo', 'signature', 'password'].includes(f.type));

// Totalurile cardului calculate pe înregistrări. -> element sau null
export async function cardTotalsEl(t) {
  const spec = t.card?.totals || {};
  const ids = Object.keys(spec).filter(id => AGG.some(([k]) => spec[id][k]));
  if (!ids.length) return null;
  await loadSubs(t);
  const recs = await db.listInreg(t.id);
  const tt = {
    ...t,
    fields: t.fields.map(f => (spec[f.id] ? { ...f, totals: Object.fromEntries(AGG.map(([k]) => [k, !!spec[f.id][k]])), totAlign: spec[f.id].align || 'left', totNewRow: !!spec[f.id].newRow } : { ...f, totals: {} })),
  };
  const tot = computeTotals(tt, recs);
  return tot.length ? h('div', { class: 'cardtot' }, renderTotals(tot)) : null;
}

// ---- Setările tabelului. -> true dacă s-a salvat
export async function tableSettings(t) {
  const d = { name: t.name, totals: structuredClone(t.card?.totals || {}) };
  const name = h('input', { type: 'text', value: d.name, oninput: e => { d.name = e.target.value; } });
  const list = h('div', { class: 'stack cardtot-edit' });
  const seg = (o, key) => h('div', { class: 'seg', role: 'group' }, ALIGNS.map(([k, l]) => h('button', {
    type: 'button', class: (o[key] || 'left') === k ? 'on' : '', 'aria-pressed': String((o[key] || 'left') === k),
    onclick: () => { o[key] = k; draw(); },
  }, l)));
  const draw = () => list.replaceChildren(...cardFields(t).map(f => {
    const o = d.totals[f.id] || (d.totals[f.id] = {});
    const any = AGG.some(([k]) => o[k]);
    return h('div', { class: 'ct-field' + (any ? ' on' : '') },
      h('div', { class: 'ct-name' }, f.name),
      h('div', { class: 'chips' }, aggsFor(f).map(([k, l]) => h('button', {
        type: 'button', class: 'chip' + (o[k] ? ' on' : ''), 'aria-pressed': String(!!o[k]), onclick: () => { o[k] = !o[k]; draw(); },
      }, l))),
      any ? fieldRow('Poziția pe card', seg(o, 'align')) : null,
      any ? swRow('Rând nou', o, 'newRow') : null);
  }));
  draw();
  const ok = await modal({
    title: 'Setările tabelului',
    body: h('div', { class: 'stack settings' },
      fieldRow('Nume', name),
      h('div', { class: 'frow' }, h('label', { class: 'flabel' }, 'Totaluri pe cardul tabelului'),
        h('p', { class: 'muted small' }, 'Se afișează pe cardul tabelului din ecranul colecției, cu litere mai mici, așezate ca totalurile listei (stânga, centru, dreapta; rând nou).'),
        list)),
    buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, {
      label: 'Salvează', value: true, cls: 'primary',
      check: () => { if (d.name.trim()) return true; toast('Scrie numele tabelului', 'err'); return false; },
    }],
  });
  if (!ok) return false;
  const totals = {};
  for (const [id, o] of Object.entries(d.totals)) {
    if (!AGG.some(([k]) => o[k]) || !t.fields.some(f => f.id === id)) continue;
    totals[id] = { ...Object.fromEntries(AGG.filter(([k]) => o[k]).map(([k]) => [k, true])), ...(o.align && o.align !== 'left' ? { align: o.align } : {}), ...(o.newRow ? { newRow: true } : {}) };
  }
  const cur = await db.getTabel(t.id);
  cur.name = d.name.trim();
  if (Object.keys(totals).length) cur.card = { ...(cur.card || {}), totals }; else delete cur.card;
  await db.saveTabel(cur);
  Object.assign(t, cur);
  if (!cur.card) delete t.card;
  toast('Setările tabelului au fost salvate');
  return true;
}
