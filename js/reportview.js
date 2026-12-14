// Previzualizarea rapoartelor în aplicație (etapa 3, R9), pe tot ecranul:
//   – paginile una lângă alta: glisare stânga / dreapta între pagini, ‹ › și „Pagina x din y” cu salt la o pagină;
//   – apropiere cu două degete (și Ctrl + rotița pe calculator), − / + și „Potrivește”; apropiată, pagina se mută cu degetul;
//   – generarea pe rând: paginile apar pe măsură ce sunt gata, cu bara de progres și „Oprește”;
//   – sus: Tipărește, Trimite / salvează PDF și, pentru un raport salvat deschis din listă / din cardul lui, Design (editorul);
//   – din ⋮: „Fixează în meniul listei” (raportul apare direct în ⋮ al listei).
// Imaginile (fotografii, logo) intră în PDF separat, la rezoluție mare; aici se pun peste pagină, la locul lor.
import * as db from './db.js';
import { h, icon, modal, sheet, toast } from './ui.js';
import { safeFileName } from './format.js';

const ZMIN = 1, ZMAX = 4;

// render(opts) = funcția care desenează raportul cu opts = { onLayout, onPage, stop } (vezi renderReport).
// o = { t, fm, title, render, onDesign }. onDesign: butonul „Design” (macheta raportului în editor); se cheamă
// după închiderea previzualizării. Întoarce după închidere.
export async function previewReport({ t, fm, title, render, onDesign = null }) {
  let toDesign = false;
  const urls = [];
  const pages = [];       // paginile gata (pentru PDF / tipărire)
  let total = 0, done = false, stopped = false, stopReq = false, landscape = fm.page === 'A4L';
  let zoom = 1, cur = 0;
  const mmW = () => (landscape ? 297 : 210);

  const track = h('div', { class: 'rv-track', tabindex: '0', 'aria-label': 'Paginile raportului' });
  const bar = h('div', { class: 'rv-bar' }, h('span', { class: 'rv-fill' }));
  const status = h('span', { class: 'small' }, 'Se așază paginile…');
  const stopBtn = h('button', { type: 'button', class: 'btn sm', onclick: () => { stopReq = true; stopBtn.disabled = true; } }, 'Oprește');
  const prog = h('div', { class: 'rv-prog' }, bar, h('div', { class: 'rv-pl' }, status, stopBtn));
  const pageIn = h('input', { type: 'number', min: 1, value: 1, inputmode: 'numeric', class: 'rv-pin', 'aria-label': 'Pagina', onchange: e => goTo(+e.target.value - 1) });
  const ofTxt = h('span', { class: 'small' }, 'din …');
  const zoomTxt = h('span', { class: 'small rv-z' }, '100%');
  const btn = (ic, label, run) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick: run }, icon(ic));
  const pinned = () => !!(t.forms || []).find(x => x.id === fm.id)?.pinned;

  const box = h('div', { class: 'rv' },
    h('div', { class: 'rv-top' },
      btn('x', 'Închide', () => close?.()),
      h('div', { class: 'grow rv-title' }, h('b', {}, fm.name), h('span', { class: 'small muted' }, ' · ' + t.name)),
      onDesign ? btn('design', 'Design', () => { toDesign = true; close?.(); }) : null,
      btn('save', 'Tipărește', () => withPages(async ps => (await import('./export.js')).printPages(ps))),
      btn('share', 'Trimite / salvează PDF', () => withPages(sendPdf)),
      btn('more', 'Mai multe', more)),
    prog, track,
    h('div', { class: 'rv-nav' },
      btn('left', 'Pagina anterioară', () => goTo(cur - 1)),
      pageIn, ofTxt,
      btn('right', 'Pagina următoare', () => goTo(cur + 1)),
      h('span', { class: 'grow' }),
      btn('minus', 'Micșorează', () => setZoom(zoom / 1.5)),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => setZoom(1) }, 'Potrivește'),
      btn('plus', 'Mărește', () => setZoom(zoom * 1.5)), zoomTxt));
  let close = null;

  // ---- paginile
  const slides = [];
  function slide(i) {
    const ph = h('div', { class: 'rv-page rv-wait', style: `aspect-ratio:${landscape ? '297/210' : '210/297'}` }, h('span', { class: 'muted small' }, `Pagina ${i + 1}…`));
    ph._ratio = landscape ? 297 / 210 : 210 / 297;
    const s = h('div', { class: 'rv-slide', 'data-i': i }, ph);
    slides.push(s);
    requestAnimationFrame(() => size(ph));
    return s;
  }
  function fill(i, pg) {
    const url = URL.createObjectURL(new Blob([pg.bytes], { type: 'image/jpeg' }));
    urls.push(url);
    const page = h('div', { class: 'rv-page', style: `aspect-ratio:${pg.w}/${pg.h}` }, h('img', { src: url, alt: `Pagina ${i + 1}`, draggable: 'false' }));
    const W = mmW(), H = W * pg.h / pg.w;
    for (const im of pg.images || []) {
      const u = URL.createObjectURL(new Blob([im.bytes], { type: 'image/jpeg' }));
      urls.push(u);
      page.append(h('img', { class: 'rv-im', src: u, alt: '', draggable: 'false', style: `left:${im.x / W * 100}%;top:${im.y / H * 100}%;width:${im.w / W * 100}%;height:${im.h / H * 100}%` }));
    }
    page._ratio = pg.w / pg.h;
    slides[i]?.replaceChildren(page);
    size(page);
  }
  // lățimea paginii: încape întreagă în ecran (pe lățime și pe înălțime), înmulțită cu apropierea
  function size(page) {
    const W = Math.max(50, track.clientWidth - 20), H = Math.max(50, track.clientHeight - 20);
    page.style.width = Math.floor(Math.min(W, H * (page._ratio || 0.707)) * zoom) + 'px';
  }
  new ResizeObserver(() => { for (const p of track.querySelectorAll('.rv-page')) size(p); track.scrollLeft = cur * track.clientWidth; }).observe(track);
  function setTotal(n) {
    total = n;
    ofTxt.textContent = `din ${n}`;
    pageIn.max = String(n);
    track.replaceChildren(...Array.from({ length: n }, (_, i) => slide(i)));
  }
  function goTo(i) {
    if (!total) return;
    cur = Math.max(0, Math.min(total - 1, Number.isFinite(i) ? i : 0));
    pageIn.value = String(cur + 1);
    track.scrollTo({ left: cur * track.clientWidth, behavior: 'auto' });
  }
  track.addEventListener('scroll', () => {
    if (zoom > 1) return;
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== cur && i >= 0 && i < total) { cur = i; pageIn.value = String(i + 1); }
  }, { passive: true });
  track.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'PageDown') goTo(cur + 1); if (e.key === 'ArrowLeft' || e.key === 'PageUp') goTo(cur - 1); });

  // ---- apropierea: două degete, Ctrl + rotița, butoanele
  function setZoom(z) {
    zoom = Math.max(ZMIN, Math.min(ZMAX, z));
    zoomTxt.textContent = Math.round(zoom * 100) + '%';
    box.classList.toggle('zoomed', zoom > 1.001);
    for (const p of track.querySelectorAll('.rv-page')) size(p);
    track.scrollLeft = cur * track.clientWidth; // rămâne pe pagina curentă
  }
  const ptrs = new Map();
  let pinch = null;
  track.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: zoom }; } });
  track.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; setZoom(pinch.z * (Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); }
  });
  const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
  track.addEventListener('pointerup', up);
  track.addEventListener('pointercancel', up);
  track.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); }, { passive: false });

  // ---- ieșirile
  async function withPages(fn) {
    if (!pages.length) return toast('Paginile nu sunt gata încă');
    if (!done) toast(`Se folosesc paginile gata (${pages.length} din ${total})`);
    return fn(pages.slice());
  }
  async function sendPdf(ps) {
    const { buildPdf } = await import('./pdf.js');
    const { deliverFile } = await import('./export.js');
    return deliverFile(buildPdf(ps, landscape, fm.name), safeFileName(`${t.name} - ${fm.name}`) + '.pdf', fm.name, ps);
  }
  async function more() {
    const on = pinned();
    await sheet(fm.name, [
      { label: on ? 'Scoate din meniul listei' : 'Fixează în meniul listei', sub: 'Raportul apare direct în ⋮ al listei', icon: 'pin', run: () => setPinned(t, fm.id, !on) },
    ]);
  }

  // ---- generarea, pe rând
  const gen = (async () => {
    try {
      const r = await render({
        onLayout: n => { setTotal(n); status.textContent = `0 din ${n} pagini`; },
        onPage: (i, pg, n) => {
          pages[i] = pg;
          fill(i, pg);
          status.textContent = `${i + 1} din ${n} pagini`;
          bar.firstChild.style.width = ((i + 1) / n * 100).toFixed(1) + '%';
        },
        stop: () => stopReq || !close,
      });
      if (!r) { close?.(); return; }
      landscape = !!r.landscape;
      stopped = !!r.stopped;
      done = !stopped;
      if (!total) setTotal(r.pages.length);
      r.pages.forEach((pg, i) => { if (!pages[i]) { pages[i] = pg; fill(i, pg); } });
      if (stopped) {
        status.textContent = `Oprit: ${pages.length} din ${total} pagini gata`;
        for (let i = pages.length; i < total; i++) slides[i]?.firstChild?.replaceChildren(h('span', { class: 'muted small' }, `Pagina ${i + 1}: oprit`));
        stopBtn.hidden = true;
      } else prog.hidden = true;
    } catch (e) {
      status.textContent = 'Eroare: ' + e.message;
      stopBtn.hidden = true;
    }
  })();

  await modal({ cls: 'rv-modal', body: c => { close = c; return box; }, onClose: () => { close = null; } });
  stopReq = true;
  await gen;
  for (const u of urls) URL.revokeObjectURL(u);
  if (toDesign) onDesign();
}

// Fixează / scoate raportul din meniul ⋮ al listei (R9.3).
export async function setPinned(t, formId, on) {
  const t0 = await db.getTabel(t.id);
  const f0 = t0?.forms?.find(x => x.id === formId);
  if (!f0) return toast('Raportul nu mai există', 'err');
  f0.pinned = on;
  await db.saveTabel(t0);
  const f1 = (t.forms || []).find(x => x.id === formId);
  if (f1) f1.pinned = on;
  toast(on ? 'Raportul apare acum în meniul listei' : 'Raportul a fost scos din meniul listei');
}
