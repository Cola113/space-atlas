// Space Atlas version-aware PWA Service Worker.
// Strategy:
//   - /api/* & /deploy-revision.txt  -> Network-Only (live weather/clouds & deploy health never stale)
//   - /assets/* & /__atlas/*         -> Cache-First (content-hashed immutable Vite bundles & binary shapes)
//   - /ephemeris/*                   -> Cache-First with bounded LRU (~80 binary chunks)
//   - HTML navigations               -> Network-First with offline cache fallback (never traps stale deploys)

const CACHE_VERSION = 'v20261216';
const ASSET_CACHE = `space-atlas-assets-${CACHE_VERSION}`;
const EPHEMERIS_CACHE = `space-atlas-ephemeris-${CACHE_VERSION}`;
const PAGE_CACHE = `space-atlas-pages-${CACHE_VERSION}`;
const MAX_EPHEMERIS_ENTRIES = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  const keep = new Set([ASSET_CACHE, EPHEMERIS_CACHE, PAGE_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
}

async function cacheFirst(request, cacheName, maxEntries = 0) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
    if (maxEntries > 0) void trimCache(cacheName, maxEntries);
  }
  return response;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const fallback = await cache.match(request);
    if (fallback) return fallback;
    throw new Error('Offline and no cached page');
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache live API endpoints or deployment revision probes
  if (url.pathname.startsWith('/api/') || url.pathname === '/deploy-revision.txt') return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/__atlas/')) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
    return;
  }

  if (url.pathname.startsWith('/ephemeris/')) {
    event.respondWith(cacheFirst(request, EPHEMERIS_CACHE, MAX_EPHEMERIS_ENTRIES));
    return;
  }
});
