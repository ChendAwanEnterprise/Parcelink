const CACHE = 'parcelink-v13';
const PRECACHE = [
  './index.html',
  './deliver.html',
  './collect.html',
  './css/style.css',
  './config.js',
  './js/common.js',
  './js/station.js',
  './icons/icon-192.png',
  './icons/favicon-64.png',
  './brand/logo-horizontal-light.webp',
  './brand/logo-full-light.webp',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function fromNetwork(request) {
  return fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  });
}

// Network first for everything, so a locker step never runs on stale code.
// The cache is only a fallback when the phone is offline.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fromNetwork(event.request).catch(() => caches.match(event.request, { ignoreSearch: true })
      .then((cached) => cached || caches.match('./index.html')))
  );
});
