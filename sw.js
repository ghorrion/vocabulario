// Guarda la app para usarla sin conexión. Al cambiar cualquier archivo, sube VERSION.
const VERSION = 'vocabulario-v10';
const ARCHIVOS = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'verbs.js', 'coche.js', 'db.js',
  'articulos.js', 'lexico.js', 'conjugaciones.js',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION)
    .then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('vocabulario-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
