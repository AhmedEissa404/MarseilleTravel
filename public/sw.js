// Marseille Travel service worker.
// Cache-first for hashed /assets bundles (their names change every deploy,
// so a cached copy can never be stale); network-first for other static
// files and for page navigations, falling back to the cached app shell
// when the network fails or takes too long, so a weak connection opens
// the app instead of a browser error page. API/auth/data responses are
// never cached.
const CACHE = 'marseille-travel-static-v5';
const SHELL = '/index.html';
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async (cache) => {
        // Cache the shell together with the exact hashed bundles it points
        // to. A shell whose bundles are missing leaves the loader spinning
        // for ever on a weak connection, which is the stuck screen this
        // version replaces.
        const response = await fetch(SHELL, { cache: 'no-cache' });
        if (!response.ok) return;
        const html = await response.clone().text();
        await cache.put(SHELL, response);
        const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
        await Promise.all(assets.map((asset) => cache.add(asset).catch(() => {})));
      })
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cacheCopy(request, response) {
  if (response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      Promise.race([
        fetch(request).then((response) => cacheCopy(SHELL, response)),
        new Promise((_, reject) => setTimeout(reject, NAVIGATION_TIMEOUT_MS)),
      ]).catch(() => caches.match(SHELL).then((cached) => cached || fetch(request)))
    );
    return;
  }

  const isStaticAsset = /\.(?:js|css|png|jpg|jpeg|svg|webp|ico|woff2?)$/.test(url.pathname);
  if (!isStaticAsset) return; // data always goes to the network
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (!response.ok) {
              // A bundle the shell points to is gone (newer deploy): the
              // cached shell is stale, drop it so the next open fetches a
              // fresh shell instead of spinning on the loader.
              caches.open(CACHE).then((cache) => cache.delete(SHELL));
              return response;
            }
            return cacheCopy(request, response);
          })
      )
    );
    return;
  }
  event.respondWith(
    fetch(request)
      .then((response) => cacheCopy(request, response))
      .catch(() => caches.match(request))
  );
});
