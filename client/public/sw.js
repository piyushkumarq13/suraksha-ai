/* Suraksha AI — offline shell cache + background replay of queued reports.
 * Network-first: always try the network, fall back to the cached shell so the
 * citizen app stays usable with no connection (reports buffer in IndexedDB,
 * then sync via the window 'online' handler in the app).
 */

const CACHE = 'suraksha-shell-v1';
const SHELL = ['/', '/index.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const { method, url } = e.request;
  // Only GET and same-origin shell navigation fall back to cache.
  if (method !== 'GET') return;

  const navReq = e.request.mode === 'navigate';
  const sameOrigin = new URL(url).origin === self.location.origin;

  if (navReq && sameOrigin) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/').then((m) => m || caches.match('/index.html')))
    );
    return;
  }

  if (sameOrigin && url.includes('/api/')) return; // never cache API, let the app queue offline
  if (sameOrigin) {
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request).catch(() => hit))
    );
  }
});