// 大學選系 offline (scripts/build.mjs): the page from the network first, its copy when offline;
// the data file and the papers, named by their content or never changed, from the phone's copy first.
const CACHE = 'apply-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL('./', location.href).pathname)) return;
  const keep = res => {
    if (res.ok && res.type === 'basic') {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(req, copy)));
    }
    return res;
  };
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(keep, () => caches.match(req, { ignoreSearch: true }).then(r => r || Response.error())));
    return;
  }
  if (/\/data\/app-data\.[0-9a-f]+\.gz$/.test(url.pathname)) {
    // (An older data file dropped once a newer one is kept.)
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok) e.waitUntil(caches.open(CACHE).then(c => c.keys().then(ks => Promise.all(ks.filter(k => /\/data\/app-data\./.test(k.url) && k.url !== req.url).map(k => c.delete(k))))));
      return keep(res);
    })));
    return;
  }
  e.respondWith(fetch(req).then(keep, () => caches.match(req).then(r => r || Response.error())));
});
