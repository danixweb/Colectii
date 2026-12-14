// Service worker: aplicația funcționează offline.
// Strategie: întâi rețeaua (ca versiunile noi să apară imediat), cu limită de timp;
// fără rețea sau dacă răspunsul întârzie, se folosește copia din cache.
const CACHE = 'colectii-v71';
const NET_TIMEOUT = 4000;
const FILES = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/trash.js', 'js/format.js', 'js/fields.js', 'js/ui.js', 'js/nav.js', 'js/state.js',
  'js/inputs.js', 'js/design.js', 'js/records.js', 'js/files.js', 'js/csv.js', 'js/export.js', 'js/layout.js', 'js/pdf.js', 'js/rules.js', 'js/related.js', 'js/formula.js', 'js/formulaeditor.js', 'js/tableref.js', 'js/serialize.js', 'js/rows.js', 'js/media.js', 'js/crypto.js', 'js/subtable.js', 'js/formview.js', 'js/formeditor.js', 'js/sheetpdf.js', 'js/config.js', 'js/gdrive.js', 'js/backup.js', 'js/biometric.js', 'js/storage.js', 'js/settings.js', 'js/templates.js', 'js/guide.js', 'js/selections.js', 'js/aggregate.js', 'js/charts.js', 'js/chartdraw.js', 'js/chartscreen.js', 'js/sections.js', 'js/expr.js', 'js/links.js', 'js/sectioneditor.js', 'js/subformview.js', 'js/report.js', 'js/reportui.js', 'js/groupsort.js', 'js/barcode.js', 'js/labels.js', 'js/reportbuild.js', 'js/reportwizard.js', 'js/reportview.js', 'js/calc.js', 'js/dashmodel.js', 'js/dashboard.js', 'js/chartfields.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const network = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    const cached = await cache.match(req, { ignoreSearch: true });
    if (!cached) return network;
    const timeout = new Promise(res => setTimeout(() => res(cached), NET_TIMEOUT));
    return Promise.race([network.catch(() => cached), timeout]);
  }));
});
