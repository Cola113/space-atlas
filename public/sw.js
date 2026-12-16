// Content-hashed bundles and /__atlas/<revision>/ assets are immutable.
// Unversioned ephemeris and pages must be revalidated online.
const CACHE_VERSION = 'v20261216b';
const ASSET_CACHE = 'space-atlas-assets-' + CACHE_VERSION;
const EPHEMERIS_CACHE = 'space-atlas-ephemeris-' + CACHE_VERSION;
const PAGE_CACHE = 'space-atlas-pages-' + CACHE_VERSION;
const MAX_EPHEMERIS_ENTRIES = 80;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  const keep = new Set([ASSET_CACHE, EPHEMERIS_CACHE, PAGE_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('space-atlas-') && !keep.has(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function respond(request, name, immutable) {
  const cache = await caches.open(name);
  if (immutable) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  let response;
  try {
    response = await fetch(request, immutable ? undefined : { cache: 'no-cache' });
  } catch (error) {
    const fallback = await cache.match(request);
    if (fallback) return fallback;
    throw error;
  }
  if (response.status === 200 && response.type === 'basic') {
    try {
      await cache.put(request, response.clone());
      if (name === EPHEMERIS_CACHE) {
        const keys = await cache.keys();
        const excess = Math.max(0, keys.length - MAX_EPHEMERIS_ENTRIES);
        await Promise.all(keys.slice(0, excess).map(key => cache.delete(key)));
      }
    } catch {
      // Storage pressure must not turn a successful download into a failed load.
    }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin || pathname.startsWith('/api/') || pathname === '/deploy-revision.txt') return;
  const pinned = /^\/__atlas\/[a-f0-9]{40}\//;
  if (request.mode === 'navigate') {
    event.respondWith(respond(request, PAGE_CACHE, false));
  } else if (pathname.replace(pinned, '/').startsWith('/ephemeris/')) {
    event.respondWith(respond(request, EPHEMERIS_CACHE, pinned.test(pathname)));
  } else if (pathname.startsWith('/assets/') || pinned.test(pathname)) {
    event.respondWith(respond(request, ASSET_CACHE, true));
  }
});
