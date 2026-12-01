/* CORNERWORK service worker — app shell offline support. No analytics; pose assets are cached only after the camera is used. */
// build: 2026-12-01T07:46:17.971Z — rewritten per build, so every deploy installs a new
// worker and the open app takes the update without being closed.
const CACHE = 'cornerwork-v15';
// Cache API stores the decoded body but keeps the original headers. Leaving
// Content-Encoding/Content-Length on the stored copy makes the browser try to
// decode an already-decoded module script, which fails with ERR_FAILED.
const STRIP_HEADERS = ['content-encoding', 'content-length', 'transfer-encoding', 'vary'];
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon-maskable-512.png',
  './fonts/barlow-condensed-600.woff2',
  './fonts/barlow-condensed-700.woff2',
  './fonts/barlow-condensed-800.woff2',
  './fonts/inter-400.woff2',
  './fonts/inter-500.woff2',
  './fonts/inter-600.woff2',
  './fonts/inter-700.woff2',
];

async function putFresh(cache, url) {
  const response = await fetch(url, { cache: 'reload' });
  if (!response.ok) throw new Error(`${url} -> ${response.status}`);
  const headers = new Headers(response.headers);
  STRIP_HEADERS.forEach((header) => headers.delete(header));
  const body = await response.arrayBuffer();
  await cache.put(url, new Response(body, { status: response.status, statusText: response.statusText, headers }));
}

async function store(cache, request, response) {
  if (response.type === 'opaque') {
    await cache.put(request, response);
    return;
  }
  if (!response.ok) return;
  const headers = new Headers(response.headers);
  STRIP_HEADERS.forEach((header) => headers.delete(header));
  const body = await response.clone().arrayBuffer();
  await cache.put(request, new Response(body, { status: response.status, statusText: response.statusText, headers }));
}

// The hashed JS/CSS is only referenced from the built index.html. Cache it at
// install time so the very first visit is enough for an offline launch —
// otherwise iOS installs a shell whose app code only appears on a second visit.
async function precacheBuild(cache) {
  try {
    const response = await fetch('./index.html', { cache: 'reload' });
    if (!response.ok) return;
    const html = await response.text();
    const urls = new Set();
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const value = match[1];
      if (!value || /^(?:data:|https?:|#|mailto:)/i.test(value)) continue;
      let url;
      try {
        url = new URL(value, new URL('./index.html', self.registration.scope));
      } catch {
        continue;
      }
      if (url.origin !== self.location.origin) continue;
      if (!/\.(?:js|css|woff2?|png|svg|webp)$/i.test(url.pathname)) continue;
      urls.add(url.href);
    }
    await Promise.allSettled([...urls].map((url) => putFresh(cache, url)));
  } catch {
    // A failed precache still leaves the shell usable; runtime caching retries.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.allSettled(SHELL.map((url) => putFresh(cache, url)));
      await precacheBuild(cache);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// The page asks a waiting worker to take over, so an already-installed app
// updates itself instead of sitting one build behind until every tab closes.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text?.() ?? '' };
  }
  const target = new URL(data.url || './#/circle', self.registration.scope).href;
  const title = data.title || 'CORNERWORK';
  const options = {
    body: data.body || 'New activity in your Circle.',
    icon: new URL('icons/icon-192.png', self.registration.scope).href,
    badge: new URL('icons/icon-192.png', self.registration.scope).href,
    tag: data.tag || 'cornerwork',
    renotify: true,
    data: { url: target },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './#/circle', self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const exact = windows.find((client) => client.url === target);
      if (exact) {
        await exact.focus();
        return;
      }
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        if ('navigate' in existing) await existing.navigate(target);
        return;
      }
      await self.clients.openWindow(target);
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const poseAsset =
    url.hostname.endsWith('jsdelivr.net') || url.hostname.endsWith('storage.googleapis.com');
  if (url.origin !== self.location.origin && !poseAsset) return;
  if (poseAsset) {
    // The pose runtime and model are fetched once, then kept for offline camera sessions.
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok || response.type === 'opaque') {
              caches.open(CACHE).then((cache) => store(cache, request, response));
            }
            return response;
          }),
      ),
    );
    return;
  }


  if (request.mode === 'navigate') {
    event.respondWith(
      // no-store: the document must come from the network even while Pages
      // still sends it with a short max-age, or a new build stays invisible.
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          caches.open(CACHE).then((cache) => store(cache, request, response));
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (
            (await cache.match(request)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            new Response('CORNERWORK is offline. Reconnect once to finish installing the app.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        }),
    );
    return;
  }

    event.respondWith(
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              caches.open(CACHE).then((cache) => store(cache, request, response));
            }
            return response;
          }),
    ),
  );
});
