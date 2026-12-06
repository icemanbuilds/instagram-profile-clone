/* Offline shell: caches the app files only. Captures and uploads never enter this cache. */
const VERSION = 'clearday-v2-2';
const FILES = ['./', 'index.html', 'profile.html', 'settings.html', 'import.html', 'css/import.css', 'js/zip.js', 'js/igexport.js', 'js/gridcut.js', 'js/import.js', 'css/day.css', 'css/profile.css',
  'js/config.js', 'js/icons.js', 'js/store.js', 'js/api.js', 'js/profile.js', 'js/settings.js', 'js/landing.js', 'js/offline.js',
  'img/icon.svg', 'img/sample-phone.jpg', ...Array.from({length: 9}, (_, i) => 'img/sample/' + (i + 1) + '.jpg')];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES.map(f => new URL(f, self.registration.scope).href)).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});
// Network first so updates arrive; the cache answers only when offline.
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (error) {
      const hit = await cache.match(req, {ignoreSearch: true});
      if (hit) return hit;
      throw error;
    }
  })());
});
