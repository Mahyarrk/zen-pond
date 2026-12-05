// SPDX-License-Identifier: MIT
// zen-pond service worker template (ADR-001 C-091..C-093).
// vite.config.ts emits this at the dist root as sw.js with the placeholders
// replaced at build time: the cache name carries a hash of every emitted
// asset, so a new build always produces a new cache and the old one is
// deleted on activation. Never edited downstream without re-running the
// blind precache suite.
const CACHE_NAME = "zen-pond-83921b40e70dd8c4";
const PRECACHE_URLS = ["/zen-pond/","/zen-pond/assets/index-DNxBgG9E.js","/zen-pond/icons/apple-touch-icon.png","/zen-pond/icons/icon-192.png","/zen-pond/icons/icon-512.png","/zen-pond/index.html","/zen-pond/inv008-probe.asset","/zen-pond/manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Only retire zen-pond caches — this origin (mahyarrk.github.io) hosts other sites' caches too.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('zen-pond-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Precache-backed worker: same-origin GET asset requests are served from the
// cache and fall back to the network; cross-origin and non-GET are never
// intercepted, so nothing foreign is ever cached (C-092). Page navigations
// are network-first so a new deploy lands on the very next reload, with the
// precache as the offline fallback (C-091).
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/zen-pond/', copy));
          return res;
        })
        .catch(() => caches.match('/zen-pond/')),
    );
    return;
  }
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});
