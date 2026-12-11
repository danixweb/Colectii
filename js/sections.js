// Formularele și rapoartele pe secțiuni, ca în Access (etapa 3, R3.1). Modul fără dependențe: îl folosesc
// normTable (la citirea tabelului), editorul, formularul, tipărirea și fișierele.
//
// Formular de ecran: { id, name, kind: 'screen', view: 'single' | 'continuous', cols, rowH, snap, known,
//   sections: { header, detail, footer } }                                  – Antet formular / Detaliu / Subsol formular
// Raport:            { id, name, kind: 'report', page: 'A4P' | 'A4L' | 'labels', margins, labels, cols, rowH, snap, known,
//   source: { kind: 'record' | 'table' | 'selection' | 'view', sid },  – 'record' = o fișă pe înregistrare (fostele machete de tipărire)
//   groups: [{ fid, by, n, dir, header, footer, keepTogether }],       – gruparea și ordinea (Sort & Group)
//   sorts:  [{ fid, dir }],                                            – ordonări fără antet / subsol de grupă
//   pageHF: 'all' | 'notRH' | 'notRF' | 'notBoth',                     – antetul / subsolul de pagină și paginile cu antet / subsol raport
//   sections: { reportHeader, pageHeader, detail, pageFooter, reportFooter } }
// Secțiune: { visible, h (rânduri de grilă; null = după elemente), bg, altBg, canGrow, canShrink,
//   forceNew: 'none' | 'before' | 'after' | 'both', keepTogether, repeat, fixed, items: [element] }
//
// Pe disc nu există `items` la nivelul machetei: elementele stau în secțiuni. În memorie, normForm (formview.js)
// pune `fm.items` = elementele Detaliului (același tablou), ca editorul și tipărirea de acum să lucreze ca înainte;
// la salvare, migrateForm le scrie înapoi în Detaliu.

export const SCREEN_KEYS = ['header', 'detail', 'footer'];
export const REPORT_KEYS = ['reportHeader', 'pageHeader', 'detail', 'pageFooter', 'reportFooter'];
export const SECTION_NAMES = {
  header: 'Antet formular', detail: 'Detaliu', footer: 'Subsol formular',
  reportHeader: 'Antet raport', pageHeader: 'Antet pagină', pageFooter: 'Subsol pagină', reportFooter: 'Subsol raport',
  groupHeader: 'Antet grupă', groupFooter: 'Subsol grupă',
};
export const FORCE_NEW = ['none', 'before', 'after', 'both'];
export const PAGE_HF = ['all', 'notRH', 'notRF', 'notBoth'];

export const isReport = fm => fm?.kind === 'report' || fm?.kind === 'print';
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const num = (v, d = null) => (v === '' || v == null || !isFinite(+v) ? d : +v);

export function normSection(s, visible = true) {
  s = s && typeof s === 'object' ? s : {};
  return {
    visible: bool(s.visible, visible),
    h: num(s.h),
    bg: typeof s.bg === 'string' ? s.bg : '',
    altBg: typeof s.altBg === 'string' ? s.altBg : '',
    canGrow: bool(s.canGrow, true),
    canShrink: bool(s.canShrink, false),
    forceNew: FORCE_NEW.includes(s.forceNew) ? s.forceNew : 'none',
    keepTogether: bool(s.keepTogether, false),
    repeat: bool(s.repeat, false),
    fixed: bool(s.fixed, false), // formular: Antetul / Subsolul stă pe loc la derulare
    items: Array.isArray(s.items) ? s.items : [],
  };
}
const normGroup = g => ({
  fid: String(g?.fid || ''), by: g?.by || 'value', n: num(g?.n, 0), dir: g?.dir === -1 ? -1 : 1,
  header: g?.header ? normSection(g.header) : null, footer: g?.footer ? normSection(g.footer) : null,
  keepTogether: ['none', 'whole', 'first'].includes(g?.keepTogether) ? g.keepTogether : 'none',
});

// Macheta în forma de pe disc (versiunea 3). Primește orice formă: veche (items la nivelul machetei,
// kind 'print'), nouă sau din memorie (cu `items` = Detaliul, eventual modificat de editor). Idempotentă.
export function migrateForm(fm) {
  if (!fm || typeof fm !== 'object') return fm;
  const rep = isReport(fm);
  const src = fm.sections && typeof fm.sections === 'object' ? fm.sections : {};
  const detailItems = Array.isArray(fm.items) ? fm.items : src.detail?.items;
  const { items, sections, ...rest } = fm;
  if (!rep) {
    return {
      ...rest, kind: 'screen', view: fm.view === 'continuous' ? 'continuous' : 'single',
      sections: {
        header: normSection(src.header, false),
        detail: normSection({ ...src.detail, items: detailItems }),
        footer: normSection(src.footer, false),
      },
    };
  }
  // fostele machete de tipărire: o fișă pe înregistrare (fiecare de la pagină nouă), ca înainte
  const legacy = fm.kind === 'print' || !fm.sections;
  return {
    ...rest, kind: 'report',
    page: ['A4P', 'A4L', 'labels'].includes(fm.page) ? fm.page : 'A4P',
    labels: fm.labels && typeof fm.labels === 'object' ? fm.labels : null,
    source: legacy ? { kind: 'record', sid: '' } : { kind: ['record', 'table', 'selection', 'view'].includes(fm.source?.kind) ? fm.source.kind : 'table', sid: String(fm.source?.sid || '') },
    groups: Array.isArray(fm.groups) ? fm.groups.map(normGroup) : [],
    sorts: Array.isArray(fm.sorts) ? fm.sorts.filter(s => s?.fid).map(s => ({ fid: String(s.fid), dir: s.dir === -1 ? -1 : 1 })) : [],
    pageHF: PAGE_HF.includes(fm.pageHF) ? fm.pageHF : 'all',
    sections: {
      reportHeader: normSection(src.reportHeader, false),
      pageHeader: normSection(src.pageHeader, false),
      detail: normSection(legacy ? { forceNew: 'before', ...src.detail, items: detailItems } : { ...src.detail, items: detailItems }),
      pageFooter: normSection(src.pageFooter, false),
      reportFooter: normSection(src.reportFooter, false),
    },
  };
}

// Toate secțiunile unei machete, în ordinea de pe pagină: [{ key, name, s, level? }]
export function sectionList(fm) {
  const S = fm.sections || {};
  if (!isReport(fm)) return SCREEN_KEYS.map(key => ({ key, name: SECTION_NAMES[key], s: S[key] })).filter(x => x.s);
  const gs = fm.groups || [];
  return [
    { key: 'reportHeader', name: SECTION_NAMES.reportHeader, s: S.reportHeader },
    { key: 'pageHeader', name: SECTION_NAMES.pageHeader, s: S.pageHeader },
    ...gs.map((g, i) => g.header && { key: 'gh' + i, level: i, name: `${SECTION_NAMES.groupHeader} ${i + 1}`, s: g.header }),
    { key: 'detail', name: SECTION_NAMES.detail, s: S.detail },
    ...gs.map((g, i) => g.footer && { key: 'gf' + i, level: i, name: `${SECTION_NAMES.groupFooter} ${i + 1}`, s: g.footer }).reverse(),
    { key: 'pageFooter', name: SECTION_NAMES.pageFooter, s: S.pageFooter },
    { key: 'reportFooter', name: SECTION_NAMES.reportFooter, s: S.reportFooter },
  ].filter(x => x && x.s);
}

// Numărul elementelor (toate secțiunile)
export const itemCount = fm => sectionList(migrateForm(fm)).reduce((n, x) => n + x.s.items.length, 0);
