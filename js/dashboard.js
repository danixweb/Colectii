// Panouri de bord (R11 G5): grafice din tabelele unei colecții, pe un singur ecran, cu un filtru comun de perioadă.
//   #/c/:cid/panouri        – panourile colecției;
//   #/c/:cid/panou/:id      – panoul: plăcile (graficele), filtrul de perioadă, editarea plăcilor, PNG și PDF.
// Modelul stă în colecție (c.dashboards), ca plăcile să poată veni din tabele diferite:
//   { id, name, tiles: [{ tid, chartId, size: 'half' | 'full' }],
//     filter: { period, from, to, dates: { tid: fid } } }
// c.dashPin = id-ul panoului fixat (apare pe cardul colecției).
// Atingerea unei plăci deschide graficul pe tot ecranul, cu filtrul panoului (state.dashFilter).
import * as db from './db.js';
import { h, icon, toast, confirmBox, promptBox, sheet, choose, fab, emptyState, modal, fieldRow, listItem, helpPair } from './ui.js';
import { go, replace, render as rerender } from './nav.js';
import { state, viewState } from './state.js';
import { notFound } from './design.js';
import { computeRows } from './records.js';
import { loadSubs } from './subtable.js';
import { loadExt, chartExtIds } from './chartfields.js';
import * as C from './charts.js';
import * as D from './chartdraw.js';
import { deliverFile } from './export.js';
import { uid, uniqueName, safeFileName, fmtDate, todayISO, nowTime } from './format.js';
import { PERIODS, SMALL, normDash, dashboardsOf, periodRange, periodLabel } from './dashmodel.js';
export { PERIODS, normDash, dashboardsOf, periodRange, periodLabel, remapDashboards } from './dashmodel.js';

// Câmpul dată după care se filtrează un tabel: cel ales în panou sau primul câmp dată.
export const dateFieldsOf = t => t.fields.filter(C.isDateField);
export function dateFieldFor(dash, t) {
  const fs = dateFieldsOf(t);
  return fs.find(f => f.id === dash.filter.dates[t.id]) || fs[0] || null;
}

// Tabelele plăcilor, cu înregistrările lor (și subtabelele, pentru formule), o singură dată pe panou.
export async function loadTables(tids) {
  const out = new Map();
  for (const tid of new Set(tids)) {
    const t = await db.getTabel(tid);
    if (!t) continue;
    const recs = await db.listInreg(tid);
    await loadSubs(t);
    await loadExt(t, chartExtIds(t));
    out.set(tid, { t, recs });
  }
  return out;
}

// Datele unei plăci: sursa graficului (tabel / lista afișată / selecție), apoi perioada panoului.
// -> { t, c, d, filtered: true | false (fără câmp dată) | null (fără filtru ales), field }
export function tileData(dash, entry, tile, today) {
  const { t, recs } = entry;
  const c = (t.charts || []).map(C.normChart).find(x => x.id === tile.chartId);
  if (!c) return null;
  const viewRows = c.source.kind === 'view' ? computeRows(t, recs, viewState(t.id)) : null;
  let rows = C.chartRows(t, recs, c, { viewRows });
  const range = periodRange(dash.filter, today);
  const f = range ? dateFieldFor(dash, t) : null;
  if (rows && range && f) rows = C.filterByDate(t, rows, f.id, range.from, range.to);
  const d = C.chartData(t, rows || [], c);
  if (rows == null) d.note = 'Selecția graficului nu mai există.';
  return { t, c, d, filtered: range ? !!f : null, field: f };
}

async function saveDash(c, dash) {
  const list = dashboardsOf(c);
  const i = list.findIndex(x => x.id === dash.id);
  if (i >= 0) list[i] = normDash(dash); else list.push(normDash(dash));
  c.dashboards = list;
  await db.saveColectie(c);
}
// Adaugă o placă (din „Grafic nou…”, după salvarea graficului)
export async function addTile(cid, did, tid, chartId) {
  const c = await db.getColectie(cid);
  const dash = c && dashboardsOf(c).find(x => x.id === did);
  if (!dash) return false;
  dash.tiles.push({ tid, chartId, size: 'full' });
  await saveDash(c, dash);
  return true;
}

// ================= Lista panourilor =================
export async function screenPanouri(ctx, el, cid) {
  const c = await db.getColectie(cid);
  if (!c) return notFound(ctx, el);
  ctx.setTitle('Panouri – ' + c.name);
  ctx.back = '#/c/' + cid;
  const list = dashboardsOf(c);
  const create = async () => {
    const name = await promptBox('Panou nou', '', { placeholder: 'ex. Bugetul lunii', okLabel: 'Creează' });
    if (!name) return;
    const dash = normDash({ name: uniqueName(name, list.map(x => x.name)) });
    await saveDash(c, dash);
    go(`#/c/${cid}/panou/${dash.id}?edit`);
  };
  el.append(fab(create, 'plus', 'Panou nou'));
  if (!list.length) {
    el.append(emptyState('Niciun panou', 'Un panou de bord pune pe același ecran grafice din tabelele colecției (ex. cheltuielile lunii, veniturile, stocul), cu un filtru comun de perioadă.'),
      h('div', { class: 'center btnrow' }, h('button', { type: 'button', class: 'btn primary', onclick: create }, icon('plus'), 'Panou nou')));
    return;
  }
  for (const d of list.sort((a, b) => a.name.localeCompare(b.name, 'ro'))) {
    el.append(listItem({
      title: d.name + (c.dashPin === d.id ? ' 📌' : ''),
      sub: `${d.tiles.length} ${d.tiles.length === 1 ? 'grafic' : 'grafice'} · ${periodLabel(d.filter)}`,
      ic: 'dashboard',
      onclick: () => go(`#/c/${cid}/panou/${d.id}`),
      menu: () => dashMenu(c, d),
    }));
  }
}

function dashMenu(c, d) {
  return sheet(d.name, [
    { label: 'Redenumește…', icon: 'edit', run: async () => {
      const name = await promptBox('Numele panoului', d.name, { okLabel: 'Salvează' });
      if (!name) return;
      d.name = name; await saveDash(c, d); rerender();
    } },
    { label: c.dashPin === d.id ? 'Scoate de pe cardul colecției' : 'Fixează pe cardul colecției', icon: 'pin', run: async () => {
      c.dashPin = c.dashPin === d.id ? '' : d.id; await db.saveColectie(c); toast(c.dashPin ? 'Panoul apare pe cardul colecției' : 'Panoul nu mai e fixat'); rerender();
    } },
    { label: 'Duplică panoul', icon: 'copy', run: async () => {
      const copy = normDash({ ...structuredClone(d), id: uid(), name: uniqueName(d.name + ' (copie)', dashboardsOf(c).map(x => x.name)) });
      await saveDash(c, copy); rerender();
    } },
    { label: 'Șterge panoul', icon: 'trash', danger: true, run: async () => {
      if (!(await confirmBox(`Ștergi panoul „${d.name}”? Graficele rămân în tabelele lor.`, 'Șterge', true))) return;
      c.dashboards = dashboardsOf(c).filter(x => x.id !== d.id);
      if (c.dashPin === d.id) c.dashPin = '';
      await db.saveColectie(c);
      toast('Panoul a fost șters');
      if (location.hash.includes('/panou/')) go(`#/c/${c.id}/panouri`); else rerender();
    } },
  ]);
}

// ================= Panoul =================
export async function screenPanou(ctx, el, cid, did) {
  let editing = /[?&]edit\b/.test(did);
  did = did.split('?')[0];
  const c = await db.getColectie(cid);
  let dash = c && dashboardsOf(c).find(x => x.id === did);
  if (!dash) return notFound(ctx, el);
  ctx.setTitle(dash.name);
  ctx.back = `#/c/${cid}/panouri`;
  const tables = await loadTables(dash.tiles.map(x => x.tid));
  const allTabs = (await db.listTabele(cid)).filter(t => !t.parentTid || (t.charts || []).length);
  const persist = async () => { await saveDash(c, dash); dash = dashboardsOf(c).find(x => x.id === did); };

  const bar = h('div', { class: 'dash-bar' });
  const grid = h('div', { class: 'dash-grid' });
  const foot = h('div', { class: 'dash-foot' });
  el.append(bar, grid, foot);

  const setActions = () => ctx.setActions([
    { icon: editing ? 'check' : 'edit', label: editing ? 'Gata' : 'Modifică panoul', run: () => { editing = !editing; draw(); setActions(); } },
    { icon: 'more', label: 'Meniu', run: () => sheet(dash.name, [
      { label: 'Adaugă un grafic…', icon: 'plus', run: addChart },
      { label: 'Imagine PNG (trimite sau salvează)', icon: 'share', run: () => dashPng(dash, items()) },
      { label: 'PDF (pagini A4)', icon: 'save', run: () => dashPdf(dash, items()) },
      { label: 'Câmpul dată pentru fiecare tabel…', icon: 'calendar', run: dateFields },
      { label: 'Mai multe…', icon: 'more', run: () => dashMenu(c, dash) },
    ]) },
  ]);
  setActions();

  // datele plăcilor, cu filtrul de acum
  const items = () => dash.tiles.map((tile, i) => {
    const e = tables.get(tile.tid);
    const td = e ? tileData(dash, e, tile) : null;
    return { tile, i, ...(td || {}), missing: !td };
  });

  // ---- bara filtrului: perioada (un singur select) și, la „Între datele…”, cele două date
  function drawBar() {
    const sel = h('select', { 'aria-label': 'Perioada', onchange: async e => {
      dash.filter.period = e.target.value;
      if (dash.filter.period === 'range' && !dash.filter.from && !dash.filter.to) { const r = periodRange({ period: 'month' }); dash.filter.from = r.from; dash.filter.to = r.to; }
      await persist(); drawBar(); draw();
    } }, PERIODS.map(([k, l]) => h('option', { value: k, selected: dash.filter.period === k }, l)));
    const dateIn = key => {
      const i = h('input', { type: 'date', value: dash.filter[key] || '', 'aria-label': key === 'from' ? 'De la' : 'Până la' });
      i.addEventListener('change', async () => { dash.filter[key] = i.value; await persist(); draw(); });
      return i;
    };
    bar.replaceChildren(h('span', { class: 'dash-bar-l' }, icon('calendar'), 'Perioada'), sel,
      ...(dash.filter.period === 'range' ? [dateIn('from'), h('span', {}, '–'), dateIn('to')] : []));
  }

  // ---- plăcile
  let rt;
  function draw() {
    grid.classList.toggle('editing', editing);
    const list = items();
    const tiles = list.map(it => {
      const small = it.c && SMALL.includes(it.c.type);
      const box = h('div', { class: `dash-tile ${it.tile.size}${small ? ' small' : ''}`, 'data-i': it.i });
      const head = h('div', { class: 'dash-th' },
        h('div', { class: 'grow' }, h('div', { class: 'dash-tt' }, it.missing ? 'Grafic lipsă' : it.c.name),
          h('div', { class: 'dash-ts' }, it.missing ? 'Graficul sau tabelul a fost șters.' : it.t.name,
            it.filtered === false ? h('span', { class: 'dash-nof' }, ' · fără filtru') : null)));
      if (editing) head.append(h('div', { class: 'dash-tools' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Mută mai sus', disabled: it.i === 0 || null, onclick: () => move(it.i, -1) }, icon('up')),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Mută mai jos', disabled: it.i === list.length - 1 || null, onclick: () => move(it.i, 1) }, icon('down')),
        h('button', { type: 'button', class: 'btn sm dash-size', 'aria-label': it.tile.size === 'half' ? 'Fă-l întreg' : 'Fă-l jumătate', onclick: () => resize(it.i) }, it.tile.size === 'half' ? '½' : '1'),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Scoate de pe panou', onclick: () => removeTile(it.i) }, icon('trash'))));
      box.append(head);
      if (!it.missing) {
        const pic = h('div', { class: 'dash-pic' });
        box.append(pic);
        if (!editing) {
          box.classList.add('tap');
          box.setAttribute('role', 'button');
          box.setAttribute('tabindex', '0');
          const open = () => openTile(it);
          box.addEventListener('click', open);
          box.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
        }
      }
      return box;
    });
    grid.replaceChildren(...tiles);
    // desenul, după ce plăcile au lățimea lor
    requestAnimationFrame(() => paint(list));
    // în modul Modifică: cum se așază plăcile, sub „?” lângă „Adaugă un grafic”
    const hp = editing ? helpPair('Săgețile schimbă ordinea; ½ / 1 face placa pe jumătate sau pe toată lățimea (pe telefon, două cifre-cheie sau indicatoare „jumătate” stau alăturate).') : null;
    foot.replaceChildren(
      editing || !list.length ? h('div', { class: 'has-help' }, h('button', { type: 'button', class: 'btn', onclick: addChart }, icon('plus'), 'Adaugă un grafic'), hp?.btn) : null,
      hp?.box,
      !list.length && !editing ? h('p', { class: 'hint' }, 'Panoul e gol. Adaugă graficele tabelelor colecției sau creează unul nou.') : null);
  }
  function paint(list) {
    for (const it of list) {
      const pic = grid.querySelector(`.dash-tile[data-i="${it.i}"] .dash-pic`);
      if (!pic || it.missing) continue;
      const w = Math.max(160, Math.floor(pic.clientWidth || 320));
      const small = SMALL.includes(it.c.type);
      const hgt = small ? (it.c.type === 'gauge' ? Math.max(170, Math.min(240, w * 0.7)) : 120) : Math.round(Math.max(200, Math.min(320, w * 0.6)));
      pic.innerHTML = D.toSVG(D.buildScene(it.d, { w, h: hgt, header: false }));
    }
  }
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { if (grid.isConnected) paint(items()); }, 200); };
  window.addEventListener('resize', onResize);
  ctx.destroy = () => window.removeEventListener('resize', onResize);

  // graficul pe tot ecranul, cu filtrul panoului
  function openTile(it) {
    const range = periodRange(dash.filter);
    state.dashFilter = range && it.field
      ? { tid: it.t.id, chartId: it.c.id, fid: it.field.id, from: range.from, to: range.to, label: `${periodLabel(dash.filter)} (${it.field.name})`, back: `#/c/${cid}/panou/${did}` }
      : { tid: it.t.id, chartId: it.c.id, back: `#/c/${cid}/panou/${did}` };
    go(`#/t/${it.t.id}/grafic/${it.c.id}`);
  }
  async function move(i, dir) {
    const j = i + dir;
    [dash.tiles[i], dash.tiles[j]] = [dash.tiles[j], dash.tiles[i]];
    await persist(); draw();
  }
  async function resize(i) {
    dash.tiles[i].size = dash.tiles[i].size === 'half' ? 'full' : 'half';
    await persist(); draw();
  }
  async function removeTile(i) {
    dash.tiles.splice(i, 1);
    await persist(); draw();
  }
  async function addChart() {
    const opts = [];
    for (const t of allTabs) for (const ch of (t.charts || []).map(C.normChart)) {
      const on = dash.tiles.some(x => x.tid === t.id && x.chartId === ch.id);
      opts.push({ label: ch.name, sub: `${t.name} · ${C.TYPE_LABELS[ch.type]}${on ? ' · deja pe panou' : ''}`, icon: 'chart', value: { t, ch } });
    }
    opts.push({ label: 'Grafic nou…', sub: 'îl creezi acum, într-un tabel al colecției', icon: 'plus', value: 'new' });
    const it = await choose('Adaugă un grafic', opts);
    if (!it) return;
    if (it === 'new') {
      const tabs = allTabs.filter(t => t.fields.length);
      if (!tabs.length) return toast('Colecția nu are tabele cu câmpuri', 'err');
      const t = tabs.length === 1 ? tabs[0] : await choose('Grafic nou – în tabelul', tabs.map(x => ({ label: x.name, icon: 'table', value: x })));
      if (!t) return;
      state.dashAdd = { cid, did, tid: t.id };
      go(`#/t/${t.id}/grafic/new/edit`);
      return;
    }
    if (!tables.has(it.t.id)) for (const [k, v] of await loadTables([it.t.id])) tables.set(k, v);
    const small = SMALL.includes(it.ch.type);
    dash.tiles.push({ tid: it.t.id, chartId: it.ch.id, size: small ? 'half' : 'full' });
    await persist(); draw();
    toast(`„${it.ch.name}” a fost adăugat`);
  }
  // câmpul dată după care se filtrează fiecare tabel al panoului
  async function dateFields() {
    const tabs = [...tables.values()].map(x => x.t);
    if (!tabs.length) return toast('Panoul nu are încă grafice');
    const pick = {};
    const rows = tabs.map(t => {
      const fs = dateFieldsOf(t), cur = dateFieldFor(dash, t);
      if (!fs.length) return fieldRow(t.name, h('div', { class: 'muted' }, 'fără câmp dată: graficele lui nu se filtrează'));
      pick[t.id] = cur?.id || '';
      return fieldRow(t.name, h('select', { onchange: e => { pick[t.id] = e.target.value; } }, fs.map(f => h('option', { value: f.id, selected: f.id === cur?.id }, f.name))));
    });
    const ok = await modal({
      title: 'Câmpul dată al fiecărui tabel',
      help: 'Perioada panoului (ex. luna aceasta) se aplică fiecărui tabel după câmpul ales aici.',
      body: h('div', { class: 'stack' }, ...rows),
      buttons: [{ label: 'Renunță', value: false, cls: 'ghost' }, { label: 'Salvează', value: true, cls: 'primary' }],
    });
    if (!ok) return;
    dash.filter.dates = { ...dash.filter.dates, ...pick };
    await persist(); draw();
  }
  drawBar();
  draw();
}

// ================= Ieșiri: PNG și PDF =================
// Așezarea plăcilor pe rânduri: o placă „întreagă” are un rând; două „jumătăți” la rând stau alăturate.
export function layoutRows(tiles) {
  const rows = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.tile.size === 'half' && tiles[i + 1]?.tile.size === 'half') { rows.push([t, tiles[i + 1]]); i++; } else rows.push([t]);
  }
  return rows;
}
const stamp = () => fmtDate(todayISO()) + ' ' + nowTime();
const sceneOf = (it, w, hgt) => D.buildScene(it.d, { w, h: hgt, theme: 'light' });
const tileH = (it, w) => (SMALL.includes(it.c?.type) ? (it.c.type === 'gauge' ? w * 0.62 : w * 0.42) : w * 0.58);

export async function dashPng(dash, list) {
  list = list.filter(x => !x.missing);
  if (!list.length) return toast('Panoul nu are grafice');
  const W = 1200, P = 24, G = 16, half = (W - 2 * P - G) / 2;
  const rows = layoutRows(list).map(r => {
    const w = r.length === 2 ? half : W - 2 * P;
    const hh = Math.max(...r.map(it => tileH(it, w)));
    return { r, w, h: hh };
  });
  const H = P + 40 + rows.reduce((a, x) => a + x.h + G, 0) + P;
  const cv = document.createElement('canvas');
  cv.width = W * 2; cv.height = H * 2;
  const g = cv.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = '#f3f4f6'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#191919'; g.font = `600 22px ${D.FONT}`; g.textBaseline = 'middle';
  g.fillText(dash.name, P, P + 12);
  g.fillStyle = '#666'; g.font = `13px ${D.FONT}`;
  g.fillText(`Perioada: ${periodLabel(dash.filter)} · ${stamp()}`, P, P + 32);
  let y = P + 48;
  for (const row of rows) {
    row.r.forEach((it, k) => {
      const sc = sceneOf(it, Math.round(row.w), Math.round(row.h));
      const ic = D.drawCanvas(sc, document.createElement('canvas'), 2);
      g.drawImage(ic, P + k * (half + G), y, row.w, row.h);
    });
    y += row.h + G;
  }
  const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
  return deliverFile(blob, safeFileName(dash.name) + '.png', dash.name);
}

// Paginile PDF (A4 portret, 186 mm utili în lățime): rândurile de plăci, cât încap pe pagină, la 200 dpi.
export async function dashPdfPages(dash, list) {
  const { PX, FONT } = await import('./pdf.js');
  list = list.filter(x => !x.missing);
  const PW = 210, PH = 297, M = 12, G = 5, UW = PW - 2 * M, half = (UW - G) / 2;
  const rows = layoutRows(list).map(r => {
    const w = r.length === 2 ? half : UW;
    return { r, w, h: Math.min(140, Math.max(...r.map(it => tileH(it, w)))) };
  });
  const pages = [];
  let cur = null, y = 0;
  const newPage = first => {
    cur = { rows: [], first };
    pages.push(cur);
    y = M + (first ? 16 : 0);
  };
  newPage(true);
  for (const row of rows) {
    if (y + row.h > PH - M - 8 && cur.rows.length) newPage(false);
    cur.rows.push({ ...row, y });
    y += row.h + G;
  }
  const out = [];
  for (let p = 0; p < pages.length; p++) {
    const W = PW * PX, H = PH * PX;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    if (pages[p].first) {
      g.fillStyle = '#191919'; g.font = `600 ${6 * PX}px ${FONT}`;
      g.fillText(dash.name, M * PX, (M + 6) * PX);
      g.fillStyle = '#666'; g.font = `${3.2 * PX}px ${FONT}`;
      g.fillText(`Perioada: ${periodLabel(dash.filter)}`, M * PX, (M + 12) * PX);
    }
    g.fillStyle = '#666'; g.font = `${3 * PX}px ${FONT}`;
    g.fillText(`${dash.name} · pagina ${p + 1} din ${pages.length} · generat ${stamp()}`, M * PX, (PH - 6) * PX);
    const pageBlob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.9));
    const images = [];
    for (const row of pages[p].rows) {
      for (let k = 0; k < row.r.length; k++) {
        const it = row.r[k];
        const sw = Math.round(row.w * 3.2), sh = Math.round(row.h * 3.2); // unitățile scenei (~ px la 81 dpi)
        const sc = sceneOf(it, sw, sh);
        const kk = ((row.w / 25.4) * 200) / sw;
        const ic = D.drawCanvas(sc, document.createElement('canvas'), kk);
        const b = await new Promise(res => ic.toBlob(res, 'image/jpeg', 0.92));
        images.push({ bytes: new Uint8Array(await b.arrayBuffer()), pw: ic.width, ph: ic.height, x: M + k * (half + G), y: row.y, w: row.w, h: row.h });
      }
    }
    out.push({ bytes: new Uint8Array(await pageBlob.arrayBuffer()), w: W, h: H, images });
  }
  return out;
}
export async function dashPdf(dash, list) {
  if (!list.some(x => !x.missing)) return toast('Panoul nu are grafice');
  toast('Se creează PDF-ul…');
  const { buildPdf } = await import('./pdf.js');
  const pages = await dashPdfPages(dash, list);
  return deliverFile(buildPdf(pages, false, dash.name), safeFileName(dash.name) + '.pdf', dash.name, pages);
}

// Butoanele panourilor (pe ecranul colecției și cardul ei)
export function dashChips(c, only = null) {
  const list = dashboardsOf(c).filter(d => !only || d.id === only);
  if (!list.length) return null;
  return h('div', { class: 'tsubs' }, list.map(d => h('button', {
    type: 'button', class: 'tsub', title: 'Panou: ' + d.name, 'aria-label': 'Panou: ' + d.name,
    onclick: e => { e.stopPropagation(); go(`#/c/${c.id}/panou/${d.id}`); },
  }, icon('dashboard'), h('span', {}, d.name))));
}
