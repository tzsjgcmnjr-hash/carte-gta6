/* Hors ligne : appli et points relus sur le réseau quand il est là, carte et photos gardées en cache. */
const APPLI = 'appli-1', CARTE = 'carte-1', PHOTOS = 'photos-1', MAXPHOTOS = 400;
const BASE = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'lib/leaflet.js', 'lib/leaflet.css', 'lib/barlow-latin-400-normal.woff2',
  'lib/barlow-latin-600-normal.woff2', 'lib/barlow-condensed-latin-700-normal.woff2', 'donnees/catalogue.json', 'donnees/points.json', 'donnees/epingles.webp', 'carte/liste.json', 'icones/icone-180.png', 'icones/icone-192.png'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(APPLI).then(c => c.addAll(BASE)).then(() => caches.open(CARTE)).then(c => c.add('carte/jour/base.bin'))); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => /^(appli|carte|photos)-/.test(n) && ![APPLI, CARTE, PHOTOS].includes(n)).map(n => caches.delete(n)))).then(() => clients.claim())));
async function dabordCache(q, nom, max) {
  const c = await caches.open(nom), d = await c.match(q); if (d) return d;
  const r = await fetch(q);
  if (r.ok) { try { await c.put(q, r.clone()); if (max) { const k = await c.keys(); if (k.length > max) await c.delete(k[0]); } } catch (e) {} }
  return r;
}
async function dabordReseau(q) {
  const c = await caches.open(APPLI), d = await c.match(q, { ignoreSearch: true });
  const net = fetch(q).then(r => { if (r.ok) c.put(q, r.clone()).catch(() => {}); return r; });
  if (!d) return net;
  return Promise.race([net.catch(() => d), new Promise(f => setTimeout(() => f(d), 2500))]);
}
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) { if (u.href.startsWith(registration.scope)) e.respondWith(u.pathname.endsWith('.bin') ? dabordCache(e.request, CARTE) : dabordReseau(e.request)); }
  else if (u.pathname.includes('/screenshots/')) e.respondWith(dabordCache(e.request, PHOTOS, MAXPHOTOS));
});
