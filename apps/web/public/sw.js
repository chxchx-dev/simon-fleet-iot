// Application shell cache. It stores only the HTML shell and build-time static
// assets (same origin, GET). It never stores API responses, tokens or any
// user- or role-specific data: that lives in the page's own storage, scoped per
// identity and cleared on logout.
const CACHE = 'simon-shell-v3';
const STATIC_PREFIX = '/_next/static/';

// Static asset paths referenced by the shell HTML, including chunks that are
// only fetched on demand (e.g. the map) and appear in the inlined payload as
// "static/chunks/…" without the /_next/ prefix.
function staticAssetsIn(html) {
  const found = new Set();
  for (const match of html.matchAll(/(?:\/_next\/)?(static\/[A-Za-z0-9_\-./]+\.(?:js|css|woff2?))/g)) {
    found.add('/_next/' + match[1]);
  }
  return [...found];
}

async function precacheShell() {
  const cache = await caches.open(CACHE);
  const response = await fetch('/', { cache: 'no-store' });
  if (!response.ok) throw new Error('shell unavailable');
  const html = await response.clone().text();
  await cache.put('/', response);
  // A missing optional asset must not abort the install.
  await Promise.allSettled(staticAssetsIn(html).map(url => cache.add(url)));
}

self.addEventListener('install', event => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('simon-shell-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network first so a new deploy is picked up; the cached shell is the offline fallback.
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok && url.pathname === '/') {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then(c => c.put('/', copy)));
          }
          return response;
        })
        .catch(() => caches.match('/').then(cached => cached || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith(STATIC_PREFIX)) {
    // Content-hashed files never change, so cache first.
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(c => c.put(request, copy)));
        }
        return response;
      })),
    );
  }
});

// The page reports the build assets it loaded (including on-demand chunks that
// are not referenced from the HTML). Only same-origin build assets are stored.
self.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'cache-assets' || !Array.isArray(data.urls)) return;
  const wanted = data.urls.filter(u => typeof u === 'string' && u.startsWith(STATIC_PREFIX) && !u.includes('..'));
  event.waitUntil(caches.open(CACHE).then(cache => Promise.allSettled(wanted.map(async u => {
    if (!(await cache.match(u))) await cache.add(u);
  }))));
});
