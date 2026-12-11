// Modelul panourilor de bord (R11 G5), fără interfață: forma panoului, perioadele filtrului și trecerea
// plăcilor pe tabelele noi la copierea colecției. Ecranele sunt în dashboard.js.
import { uid, fmtDate, todayISO, pad } from './format.js';

export const PERIODS = [
  ['all', 'Tot'], ['month', 'Luna aceasta'], ['lastmonth', 'Luna trecută'], ['30d', 'Ultimele 30 de zile'],
  ['year', 'Anul acesta'], ['lastyear', 'Anul trecut'], ['range', 'Între datele…'],
];
const PKEYS = PERIODS.map(p => p[0]);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const SMALL = ['kpi', 'gauge']; // pe telefon, două plăci „jumătate” de acest fel stau alăturate

export function normDash(d) {
  const f = d?.filter || {};
  const dates = {};
  for (const [k, v] of Object.entries(f.dates || {})) if (typeof v === 'string') dates[k] = v;
  return {
    id: d?.id || uid(), name: String(d?.name || 'Panou'),
    tiles: (Array.isArray(d?.tiles) ? d.tiles : []).filter(x => x?.tid && x?.chartId)
      .map(x => ({ tid: String(x.tid), chartId: String(x.chartId), size: x.size === 'half' ? 'half' : 'full' })),
    filter: { period: PKEYS.includes(f.period) ? f.period : 'all', from: ISO.test(f.from) ? f.from : '', to: ISO.test(f.to) ? f.to : '', dates },
  };
}
export const dashboardsOf = c => (Array.isArray(c?.dashboards) ? c.dashboards : []).map(normDash);

// Intervalul perioadei (date ISO, inclusiv) sau null pentru „Tot”. today: ziua de azi (ISO), pentru teste.
export function periodRange(filter, today = todayISO()) {
  const [y, m, d] = today.split('-').map(Number);
  const iso = (Y, M, D0) => { const x = new Date(Date.UTC(Y, M - 1, D0)); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
  switch (filter.period) {
    case 'month': return { from: iso(y, m, 1), to: iso(y, m + 1, 0) };
    case 'lastmonth': return { from: iso(y, m - 1, 1), to: iso(y, m, 0) };
    case '30d': return { from: iso(y, m, d - 29), to: today };
    case 'year': return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'lastyear': return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case 'range': return filter.from || filter.to ? { from: filter.from, to: filter.to } : null;
    default: return null;
  }
}
export function periodLabel(filter, today) {
  if (filter.period === 'range') {
    const r = periodRange(filter, today);
    return r ? `${r.from ? fmtDate(r.from) : '…'} – ${r.to ? fmtDate(r.to) : '…'}` : 'Tot';
  }
  return PERIODS.find(p => p[0] === filter.period)?.[1] || 'Tot';
}

// Id-urile tabelelor se schimbă la copierea colecției (structură, Drive, duplicare): plăcile trec pe tabelele noi.
export function remapDashboards(list, idMap) {
  return (Array.isArray(list) ? list : []).map(normDash).map(d => ({
    ...d, id: d.id,
    tiles: d.tiles.filter(x => idMap[x.tid]).map(x => ({ ...x, tid: idMap[x.tid] })),
    filter: { ...d.filter, dates: Object.fromEntries(Object.entries(d.filter.dates).filter(([k]) => idMap[k]).map(([k, v]) => [idMap[k], v])) },
  }));
}

