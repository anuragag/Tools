// Keeps the app and the photos you have seen on the phone, so it opens without signal
const V = 'rumbo-3', PICS = 'rumbo-photos', FILES = ['./', 'index.html', 'fonts.css', 'app.js', 'data.js', 'photos.js', 'geo.js', 'models.js', 'plan.js', 'three.module.min.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('rumbo-') && n !== V && n !== PICS).map(n => caches.delete(n)))).then(() => self.clients.claim())));
async function pic(req) {
  const c = await caches.open(PICS), hit = await c.match(req.url); if (hit) return hit;
  try { const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' }); if (r.ok) c.put(req.url, r.clone()); return r; } catch { return fetch(req); }
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const u = new URL(e.request.url);
  if (/^(thumb|upload)\.wikimedia\.org$/.test(u.hostname)) { e.respondWith(pic(e.request)); return; }
  if (u.origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
