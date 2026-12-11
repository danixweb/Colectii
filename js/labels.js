// Etichetele pe coli A4 (etapa 3, R8.3), ca expertul de etichete din Access.
// Raportul cu page: 'labels' are fm.labels = { preset, nx, ny, w, h, left, top, gx, gy (mm, pentru „Personalizat”),
//   pad (marginea din interiorul etichetei), order: 'rows' | 'cols', copies }.
// Conținutul unei etichete e Detaliul raportului (grila: fm.cols coloane pe lățimea etichetei, rânduri de fm.rowH mm).
// La deschidere se mai aleg „Începe de la eticheta nr.” (coli folosite parțial) și numărul de copii.
import { h, modal, fieldRow } from './ui.js';

export const SHEET = [210, 297];
export const LABEL_PRESETS = {
  '2x7': { name: '2 × 7 – 99,1 × 38,1 mm', nx: 2, ny: 7, w: 99.1, h: 38.1, left: 4.65, top: 15.15, gx: 2.5, gy: 0 },
  '3x7': { name: '3 × 7 – 63,5 × 38,1 mm', nx: 3, ny: 7, w: 63.5, h: 38.1, left: 7.2, top: 15.15, gx: 2.5, gy: 0 },
  '3x8': { name: '3 × 8 – 70 × 37 mm', nx: 3, ny: 8, w: 70, h: 37, left: 0, top: 0.5, gx: 0, gy: 0 },
  '2x4': { name: '2 × 4 – 105 × 74 mm', nx: 2, ny: 4, w: 105, h: 74, left: 0, top: 0.5, gx: 0, gy: 0 },
};
const KEYS = ['nx', 'ny', 'w', 'h', 'left', 'top', 'gx', 'gy'];
const num = (v, d) => (v === '' || v == null || !isFinite(+v) ? d : +v);

// Geometria etichetelor: { nx, ny, w, h, left, top, gx, gy, pad, order, copies, per, fits, pos(k) -> { x, y } (mm) }
export function labelGeom(fm) {
  const l = fm?.labels || {};
  const p = LABEL_PRESETS[l.preset] || (l.preset === 'custom' ? null : LABEL_PRESETS['3x7']);
  const base = p || Object.fromEntries(KEYS.map(k => [k, num(l[k], LABEL_PRESETS['3x7'][k])]));
  const G = { ...base, nx: Math.max(1, Math.round(base.nx)), ny: Math.max(1, Math.round(base.ny)), w: Math.max(5, base.w), h: Math.max(5, base.h) };
  G.pad = Math.max(0, Math.min(10, num(l.pad, 2)));
  G.order = l.order === 'cols' ? 'cols' : 'rows';
  G.copies = Math.max(1, Math.min(99, Math.round(num(l.copies, 1))));
  G.per = G.nx * G.ny;
  G.fits = G.left + G.nx * G.w + (G.nx - 1) * G.gx <= SHEET[0] + 0.05 && G.top + G.ny * G.h + (G.ny - 1) * G.gy <= SHEET[1] + 0.05;
  G.pos = k => {
    const c = G.order === 'rows' ? k % G.nx : Math.floor(k / G.ny), r = G.order === 'rows' ? Math.floor(k / G.nx) : k % G.ny;
    return { x: G.left + c * (G.w + G.gx), y: G.top + r * (G.h + G.gy), c, r };
  };
  return G;
}
export const labelName = fm => {
  const l = fm?.labels || {};
  if (l.preset === 'custom') { const g = labelGeom(fm); return `Etichete ${g.nx} × ${g.ny} (${g.w} × ${g.h} mm)`; }
  return 'Etichete ' + (LABEL_PRESETS[l.preset] || LABEL_PRESETS['3x7']).name;
};

// Locurile etichetelor pe coli: înregistrările (fiecare de `copies` ori), după `startAt - 1` locuri goale.
// -> [[înregistrare | null] pe fiecare coală]
export function labelSlots(G, rows, { startAt = 1, copies = G.copies } = {}) {
  const skip = Math.max(0, Math.min(G.per - 1, Math.round(+startAt || 1) - 1));
  const n = Math.max(1, Math.min(99, Math.round(+copies || 1)));
  const all = new Array(skip).fill(null).concat(rows.flatMap(r => new Array(n).fill(r)));
  const out = [];
  for (let i = 0; i < Math.max(1, all.length); i += G.per) out.push(Array.from({ length: G.per }, (_, k) => all[i + k] ?? null));
  return out;
}

// Dialogul „Etichetele”: coala (presetare sau personalizat), marginea interioară, ordinea, copiile. -> labels sau null
export async function labelsDialog(labels0) {
  const l = { preset: '3x7', pad: 2, order: 'rows', copies: 1, ...structuredClone(labels0 || {}) };
  if (l.preset !== 'custom' && !LABEL_PRESETS[l.preset]) l.preset = '3x7';
  for (const k of KEYS) if (l[k] == null) l[k] = (LABEL_PRESETS[l.preset] || LABEL_PRESETS['3x7'])[k];
  const box = h('div', { class: 'stack' });
  const msg = h('p', { class: 'small' });
  const check = () => {
    const G = labelGeom({ labels: l });
    msg.className = 'small ' + (G.fits ? 'muted' : 'err-text');
    msg.textContent = G.fits ? `${G.per} etichete pe coală.` : 'Etichetele nu încap pe coala A4: verifică mărimile.';
  };
  const numIn = (k, label) => fieldRow(label, h('input', { type: 'number', step: 'any', min: 0, value: l[k], 'aria-label': label, inputmode: 'decimal', oninput: e => { l[k] = e.target.value; check(); } }));
  const draw = () => {
    box.replaceChildren(
      fieldRow('Coala', h('select', {
        'aria-label': 'Coala', onchange: e => {
          l.preset = e.target.value;
          if (l.preset !== 'custom') Object.assign(l, Object.fromEntries(KEYS.map(k => [k, LABEL_PRESETS[l.preset][k]])));
          draw();
        },
      }, [...Object.entries(LABEL_PRESETS).map(([k, p]) => h('option', { value: k, selected: k === l.preset }, p.name)), h('option', { value: 'custom', selected: l.preset === 'custom' }, 'Personalizat (mărimile în mm)')])),
      l.preset === 'custom' ? h('div', { class: 'two' }, numIn('nx', 'Coloane'), numIn('ny', 'Rânduri')) : null,
      l.preset === 'custom' ? h('div', { class: 'two' }, numIn('w', 'Lățimea etichetei'), numIn('h', 'Înălțimea etichetei')) : null,
      l.preset === 'custom' ? h('div', { class: 'two' }, numIn('left', 'Marginea din stânga'), numIn('top', 'Marginea de sus')) : null,
      l.preset === 'custom' ? h('div', { class: 'two' }, numIn('gx', 'Distanța între coloane'), numIn('gy', 'Distanța între rânduri')) : null,
      numIn('pad', 'Marginea din interiorul etichetei (mm)'),
      fieldRow('Ordinea', h('select', { 'aria-label': 'Ordinea', onchange: e => { l.order = e.target.value; } },
        [['rows', 'Pe rânduri (de la stânga la dreapta)'], ['cols', 'Pe coloane (de sus în jos)']].map(([k, t]) => h('option', { value: k, selected: k === l.order }, t)))),
      numIn('copies', 'Copii pentru fiecare înregistrare'),
      msg,
      h('p', { class: 'muted small' }, 'Tipărește PDF-ul la „mărime reală” (100%, fără „potrivire în pagină”). La deschidere poți alege eticheta de la care începe (coli folosite parțial) și o pagină de probă cu contururile etichetelor.'));
    check();
  };
  draw();
  const ok = await modal({ title: 'Etichetele', body: box, buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Aplică', value: true, cls: 'primary' }] });
  if (!ok) return null;
  const out = { preset: l.preset, pad: num(l.pad, 2), order: l.order, copies: Math.max(1, Math.round(num(l.copies, 1))) };
  if (l.preset === 'custom') for (const k of KEYS) out[k] = num(l[k], LABEL_PRESETS['3x7'][k]);
  return out;
}
