// Service worker: aplicația funcționează offline.
// Strategie: răspunde din cache, apoi actualizează cache-ul din rețea (versiunea nouă apare la următoarea deschidere).
const CACHE = 'colectii-v2';
const FILES = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/format.js', 'js/fields.js', 'js/ui.js', 'js/nav.js', 'js/state.js',
  'js/inputs.js', 'js/design.js', 'js/records.js', 'js/files.js', 'js/csv.js', 'js/export.js', 'js/layout.js',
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
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    return cached || network;
  }));
});
