// Hashed assets never change, so they are served from the cache. Pages always
// come from the network and fall back to the cache only when offline; a new
// deployment is therefore visible on the next load.
const CACHE = 'spherex-v2';
const SCOPE = self.registration.scope;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('spherex-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function put(key, response) {
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(key, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const path = request.url.slice(SCOPE.length);
  if (path.startsWith('api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((res) => put(SCOPE, res)).catch(async () => (await caches.match(SCOPE)) || Response.error())
    );
  } else if (path.startsWith('assets/')) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((res) => put(request, res))));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(`${SCOPE}alarmlar`));
});
