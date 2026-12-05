// BUILD is replaced with the commit ID on each deploy (.github/workflows/pages.yml),
// so every deploy changes this file. The browser then installs the new worker,
// and js/update.js reloads open pages onto the new version.
const BUILD = '__BUILD__';
const CACHE = `parcelink-${BUILD}`;
const PRECACHE = [
  './index.html',
  './deliver.html',
  './collect.html',
  './css/style.css',
  './config.js',
  './js/update.js',
  './js/common.js',
  './js/station.js',
  './icons/icon-192.png',
  './icons/favicon-64.png',
  './brand/logo-horizontal-light.webp',
  './brand/logo-full-light.webp',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  const fresh = PRECACHE.map((path) => new Request(path, { cache: 'no-cache' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Always ask the server first, skipping the browser's HTTP cache, so a locker
// step never runs on old code. The saved copy is only used when offline.
function fromNetwork(request) {
  return fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fromNetwork(event.request).catch(() => caches.match(event.request, { ignoreSearch: true })
      .then((cached) => cached || caches.match('./index.html')))
  );
});
