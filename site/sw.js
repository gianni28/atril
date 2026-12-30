// Deja la app disponible sin internet. vendor/ no cambia: primero cache. Lo demas: primero red.
const C = 'atril-2';
const SHELL = ['./', 'style.css', 'app.js', 'score.js', 'store.js', 'detect.js', 'transpose.js', 'manifest.webmanifest', 'icon.png', 'ejemplo.musicxml', 'vendor/webmscore.js', 'vendor/webmscore.lib.data', 'vendor/webmscore.lib.wasm', 'vendor/webmscore.lib.mem.wasm', 'vendor/sounds.sf3', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = () => fetch(e.request).then(r => { if (r.ok && r.status === 200) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; });
  e.respondWith(u.pathname.includes('/vendor/') ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request)));
});
