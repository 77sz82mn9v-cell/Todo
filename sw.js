// Hält die App auf dem Gerät vor, damit sie auch ohne Internet startet.
// Mit Internet wird beim Öffnen die neueste Version geladen, sonst die gespeicherte.
const CACHE = 'todo-v21';
const FILES = ['./', './index.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Safari mag keine umgeleiteten Antworten für Seitenaufrufe: als saubere Kopie speichern
const clean = async r => r.redirected
  ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers })
  : r;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Die Seite selbst: zuerst aus dem Netz (höchstens 3 Sekunden warten), sonst gespeichert
  if (req.mode === 'navigate') {
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match('./index.html');
      const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async r => {
        if (!r.ok) throw new Error(r.status);
        const c = await clean(r);
        await cache.put('./index.html', c.clone());
        return c;
      });
      if (!hit) return net.catch(() => Response.error());
      e.waitUntil(net.catch(() => {}));
      return Promise.race([net.catch(() => hit), new Promise(res => setTimeout(() => res(hit), 3000))]);
    }));
    return;
  }

  // Symbole und Manifest: sofort aus dem Speicher, im Hintergrund auffrischen
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(async r => {
      if (!r.ok) return r;
      const c = await clean(r);
      await cache.put(req, c.clone());
      return c;
    }).catch(() => hit || Response.error());
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
