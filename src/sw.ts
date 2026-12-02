/// <reference lib="webworker" />
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

self.skipWaiting();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

async function getCachedAppShell(req: Request): Promise<Response | undefined> {
  try {
    const url = new URL(req.url);
    if (url.pathname === '/rep' || url.pathname === '/rep/' || url.searchParams.get('rep') === '1') {
      const repCache = await caches.open('rep-shell-cache');
      const repHit = await repCache.match(req);
      if (repHit) return repHit;
    }
  } catch {
    // Ignore URL parse error
  }

  return (
    (await matchPrecache('index.html')) ||
    (await matchPrecache('./index.html')) ||
    (await matchPrecache('/index.html')) ||
    (await caches.match('./index.html')) ||
    (await caches.match('/index.html')) ||
    (await caches.match('./')) ||
    (await caches.match('/'))
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate') return;

  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;

  const isRepNav =
    url.pathname === '/rep' || url.pathname === '/rep/' || url.searchParams.get('rep') === '1';

  event.respondWith(
    (async () => {
      const cachedFallback = await getCachedAppShell(req);

      const networkPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            const targetCache = isRepNav ? 'rep-shell-cache' : 'app-shell-cache';
            caches.open(targetCache).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => undefined);

      // Avoid hanging on splash screen when mobile network is slow or offline,
      // while allowing server 302 redirects (e.g. /?rep=1 -> /rep) to complete immediately.
      if (cachedFallback) {
        const fastNetwork = await Promise.race<Response | undefined>([
          networkPromise,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 4000)),
        ]);
        if (fastNetwork && (fastNetwork.ok || fastNetwork.type === 'opaqueredirect')) {
          return fastNetwork;
        }
        return cachedFallback;
      }

      const netRes = await networkPromise;
      if (netRes) return netRes;

      const lastChance = await caches.match(req);
      return lastChance || Response.error();
    })()
  );
});

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.delete('rep-shell-cache'),
      caches.delete('app-shell-cache'),
      self.clients.claim(),
    ])
  );
});

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

self.addEventListener('push', (event) => {
  let payload: PushPayload = {};
  try {
    payload = event.data ? (event.data.json() as PushPayload) : {};
  } catch {
    payload = { body: event.data?.text() || '' };
  }

  const iconUrl = new URL('cd-emblem-192.png', self.registration.scope).href;
  const targetUrl = new URL(payload.url || './', self.registration.scope).href;
  const title = payload.title || 'Cash Dash';
  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: payload.body || 'لديك إشعار جديد في Cash Dash',
    icon: iconUrl,
    badge: iconUrl,
    dir: 'rtl',
    lang: 'ar',
    tag: payload.tag || `cashdash-alert-${Date.now()}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200],
    data: { url: targetUrl },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    (event.notification.data as { url?: string } | undefined)?.url || self.registration.scope;
  const targetUrl = new URL(rawUrl, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
