/* fateboard service worker (docs/PLATFORMS.md Phase 1: offline editor, update toast).
 * Hand-written, no Workbox: workbox-build failed the repo's supply-chain check (2026-12-01).
 * The build writes sw-precache.js (src/app/pwa/precache.ts); a new build changes it, which installs a new
 * worker. The new worker WAITS until the page says "SKIP_WAITING" (the user pressed Reload in the update
 * toast), so an open board never runs half old, half new code. */
importScripts('/sw-precache.js');

const { version, files } = self.__FATE_PRECACHE;
const SHELL = `fateboard-shell-${version}`;
const RUNTIME = 'fateboard-runtime-v1';
const RUNTIME_MAX = 400;
// Servers add `Vary: Origin` / `Accept-Encoding`; module scripts send an Origin header the install did not,
// so a strict match misses every stored chunk offline. Build files never vary by those headers.
const MATCH = { ignoreVary: true };

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(files)));
});

self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys();
            await Promise.all(
                keys
                    .filter((k) => k.startsWith('fateboard-shell-') && k !== SHELL)
                    .map((k) => caches.delete(k)),
            );
            await self.clients.claim();
        })(),
    );
});

/** `/draw` → `/draw.html` (the prerendered route file), `/` → `/index.html`. */
const pageFor = (url) => {
    const path = url.pathname.replace(/\/+$/, '');
    return path ? `${path}.html` : '/index.html';
};

/** Pages: the network first (always the newest), the stored page offline. */
async function page(request) {
    try {
        return await fetch(request);
    } catch (error) {
        const cache = await caches.open(SHELL);
        const url = new URL(request.url);
        const hit =
            (await cache.match(pageFor(url), MATCH)) ||
            (await cache.match('/draw.html', MATCH)) ||
            (await cache.match('/index.html', MATCH));
        if (hit) return hit;
        throw error;
    }
}

async function remember(request, response) {
    if (!response.ok || response.type !== 'basic') return;
    const cache = await caches.open(RUNTIME);
    await cache.put(request, response);
    const keys = await cache.keys();
    // oldest first: keep the runtime cache bounded
    for (const key of keys.slice(0, Math.max(0, keys.length - RUNTIME_MAX))) await cache.delete(key);
}

/** Hashed build files never change: the stored copy, else the network (then stored). */
async function immutable(request) {
    const hit = await caches.match(request, MATCH);
    if (hit) return hit;
    const response = await fetch(request);
    void remember(request, response.clone());
    return response;
}

/** Other files (icons, gallery and template images): the stored copy now, refreshed in the background. */
async function staleWhileRevalidate(request, event) {
    const hit = await caches.match(request, MATCH);
    const refresh = fetch(request).then((response) => {
        void remember(request, response.clone());
        return response;
    });
    if (hit) {
        event.waitUntil(refresh.catch(() => undefined));
        return hit;
    }
    return refresh;
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET' || request.headers.has('range')) return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || url.pathname === '/sw-precache.js') return;
    if (request.mode === 'navigate') event.respondWith(page(request));
    else if (url.pathname.startsWith('/assets/')) event.respondWith(immutable(request));
    else event.respondWith(staleWhileRevalidate(request, event));
});
