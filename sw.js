// Run npm run precache before deploying.
// BEGIN PRECACHE
const build = '0824dbea6209d1be';
const files = [
  "app.js",
  "art.js",
  "assets/atlas.webp",
  "assets/bakery.bubble.jpg",
  "assets/board0.webp",
  "assets/board1.webp",
  "assets/board2.webp",
  "assets/board3.webp",
  "assets/board4.webp",
  "assets/board5.webp",
  "assets/board6.webp",
  "assets/board7.webp",
  "assets/finn.webp",
  "assets/gear.webp",
  "assets/glass.svg",
  "assets/hint.webp",
  "assets/hourglass.webp",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-apple.png",
  "assets/icon-maskable.png",
  "assets/lagoon.webp",
  "assets/lilita.woff2",
  "assets/lock.webp",
  "assets/nunito.woff2",
  "assets/paint.webp",
  "assets/picture.webp",
  "assets/star.webp",
  "assets/undo.webp",
  "assets/wide.webp",
  "audio.js",
  "create.js",
  "game.js",
  "generator.js",
  "index.html",
  "library.js",
  "manifest.webmanifest",
  "style.css",
  "ui.js"
];
// END PRECACHE

const scope = self.registration.scope;
const prefix = 'bubble-atlas:' + scope + ':';
const cacheName = prefix + build;
const assets = new Set(files.map((file) => new URL(file, scope).href));

self.addEventListener('install', (event) => {
  // Switch releases only after all files arrive and the previous game tabs close.
  const requests = [...assets].map((url) => new Request(url, { cache: 'reload', redirect: 'error' }));
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const stale = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== cacheName);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  // Only handle known game files. Theme generation and every other API go straight to the network.
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key = url.href === scope ? scope + 'index.html' : url.href;
  if (!assets.has(key)) return;
  event.respondWith(caches.match(key, { cacheName }).then((hit) => hit || fetch(request)));
});
