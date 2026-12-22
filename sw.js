// Offline-friendly cache: app files are refreshed in the background (stale-while-revalidate).
const CACHE = 'tagops-v1.8.0';
const SHELL = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'js/main.js', 'js/game.js', 'js/config.js', 'js/events.js', 'js/storage.js', 'js/health.js', 'js/weapons.js',
  'js/weaponView.js', 'js/weaponArt.js', 'js/audio.js', 'js/camera.js', 'js/detection.js', 'js/detectWorker.js', 'js/identify.js', 'js/net.js', 'js/hud.js', 'js/pickups.js', 'js/fx.js', 'js/drones.js', 'js/orientation.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const cdn = /cdn\.jsdelivr\.net|unpkg\.com|storage\.googleapis\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host);
  if (u.origin !== location.origin && !cdn) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    if (cdn) { // versioned libraries: cache first
      const hit = await c.match(e.request);
      return hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    }
    // app files: always ask the server for the newest version, use the cache only when offline
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch {
      return (await c.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  }));
});
