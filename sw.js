// CEAREV service worker. Bump CACHE when you want to force-refresh
// all cached files. Only the app shell is precached; everything else
// is cached on first fetch, so removed study files cannot break
// install the way a stale precache list can.
var CACHE = 'cearev-v1.0.0';
var FILES = [
  './', 'index.html', 'manifest.json',
  'styles/components.css', 'styles/layout.css',
  'styles/reset.css', 'styles/responsive.css', 'styles/tokens.css',
  'js/checklist.js', 'js/evidence.js', 'js/verify.js', 'js/auditor.js',
  'assets/gov-controls.webp', 'assets/gov-blocked.webp',
  'assets/gov-judge.webp', 'assets/gov-eval.webp',
  'assets/gov-tests.webp', 'assets/gov-usage.webp',
  'assets/gov-panel.webp', 'assets/gov-control-map.webp',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'icons/favicon-16.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }));
  self.clients.claim();
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;

  // Cross-origin requests (Supabase API/auth, GitHub raw): always go
  // straight to network, never cache, never intercept.
  if (new URL(e.request.url).origin !== self.location.origin) {
    return;
  }

  // Published hash record and governance metrics: network first so
  // fresh data arrives, cache as offline fallback.
  if (e.request.url.indexOf('hash-record.json') !== -1 ||
      e.request.url.indexOf('governance-metrics.json') !== -1) {
    e.respondWith(fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }

  // Cache first, refresh in the background so updates land next load.
  e.respondWith(caches.match(e.request).then(function (hit) {
    var network = fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    return hit || network;
  }));
});
