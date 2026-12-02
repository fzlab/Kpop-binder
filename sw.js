const CACHE_NAME = 'kbinder-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/theme.css',
  './css/components.css',
  './css/photocard3d.css',
  './js/app.js',
  './js/storage.js',
  './js/gallery3d.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
