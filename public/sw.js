// HamroLms - High-Speed PWA Service Worker
const CACHE_NAME = 'hamrolms-pwa-v48';
const OFFLINE_URL = '/offline.html';
const STATIC_ASSETS = [
  OFFLINE_URL,
  '/manifest.json',
  '/logo.webp',
  '/institute-logo.webp',
  '/institute-logo-512.webp',
  '/pwa-icon.svg',
  '/pwa-48x48.png',
  '/pwa-72x72.png',
  '/pwa-96x96.png',
  '/pwa-128x128.png',
  '/pwa-144x144.png',
  '/pwa-152x152.png',
  '/pwa-192x192.png',
  '/pwa-256x256.png',
  '/pwa-384x384.png',
  '/pwa-512x512.png',
  '/pwa-1024x1024.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-384x384.png',
  '/pwa-maskable-512x512.png',
  '/pwa-maskable-1024x1024.png',
  '/apple-touch-icon.png',
  '/screenshots/screenshot-desktop.png',
  '/screenshots/screenshot-mobile.png',
  '/widget-template.json'
];

// 1. Install Event: Pre-cache offline fallback & static assets reliably, then activate immediately
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        STATIC_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: 'reload' })).catch(() => {})
        )
      );
    })
  );
});

// 2. Activate Event: Clean ALL old cache versions, enable navigation preload & take immediate control
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
          return undefined;
        })
      );
      if ('navigationPreload' in self.registration) {
        try {
          await self.registration.navigationPreload.enable();
        } catch {}
      }
      await self.clients.claim();
    })()
  );
});

// 3. Fetch Event: Network-First for HTML & non-hashed code so app updates always appear immediately
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== location.origin) return;
  if (url.hostname.startsWith('ais-dev-')) return;
  const isPublicMediaApi = url.pathname.startsWith('/api/media/');
  if (url.pathname.startsWith('/api/') && !isPublicMediaApi) return;
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.ts')
  ) {
    return;
  }
  if (url.pathname.endsWith('sw.js') || url.pathname.endsWith('firebase-messaging-sw.js')) return;
  if (url.pathname.startsWith('/.well-known/')) return;

  if (isPublicMediaApi) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedResponse = await cache.match(event.request);
        const fetchAndCache = fetch(event.request)
          .then((networkResponse) => {
            const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              !networkResponse.redirected &&
              contentType.startsWith('image/')
            ) {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => cachedResponse || Response.error());

        if (cachedResponse) {
          event.waitUntil(fetchAndCache.catch(() => {}));
          return cachedResponse;
        }
        return fetchAndCache;
      })
    );
    return;
  }

  // A. HTML Page Navigation requests (Network-First so new builds never get stuck on old HTML)
  const isNavigation =
    event.request.mode === 'navigate' ||
    event.request.destination === 'document' ||
    (event.request.headers.get('accept') && event.request.headers.get('accept').includes('text/html'));

  if (isNavigation) {
    event.respondWith(
      (async () => {
        try {
          const preloadResponse = await event.preloadResponse;
          if (preloadResponse) {
            return preloadResponse;
          }
          return await fetch(event.request, { cache: 'no-store' });
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const offlineFallback = await cache.match(OFFLINE_URL);
          if (offlineFallback) {
            return offlineFallback;
          }
          return new Response(
            '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline - HamroLms</title></head><body style="background:#000;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center"><div><h1>Offline</h1><p>Please check your internet connection.</p></div></body></html>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  // B. Hashed Vite Code & Style Assets (/assets/*.js, /assets/*.css) - Cache-First; unhashed JS/CSS - Network-First
  const isHashedAsset = url.pathname.startsWith('/assets/') && /-[a-zA-Z0-9_-]{6,}\.(js|css)$/.test(url.pathname);
  const isScriptOrStyle =
    event.request.destination === 'script' ||
    event.request.destination === 'style' ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.startsWith('/assets/');

  if (isScriptOrStyle) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        if (isHashedAsset) {
          const cached = await cache.match(event.request);
          if (cached) return cached;
        }

        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse && networkResponse.status === 200) {
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cached = await cache.match(event.request);
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // C. Strict Static Assets Only (Images, Fonts, Manifest) - never cache HTML or dynamic extensionless pages
  const isStaticFileExt = /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json)$/i.test(url.pathname);
  const isStaticDest =
    event.request.destination === 'image' ||
    event.request.destination === 'font' ||
    event.request.destination === 'manifest';

  if (!isStaticFileExt && !isStaticDest) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchFresh = () =>
        fetch(event.request).then((networkResponse) => {
          const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            !contentType.includes('text/html') &&
            (url.origin === location.origin || url.hostname.includes('unsplash.com'))
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        });

      if (cachedResponse) {
        event.waitUntil(fetchFresh().catch(() => {}));
        return cachedResponse;
      }

      return fetchFresh().catch((err) => {
        console.warn('[SW] Fetch failed offline:', event.request.url, err);
        return Response.error();
      });
    })
  );
});

// 4. Notification Click Event: Focus or open the app at the exact Live Class route
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || (notifData.liveClassId ? `/?tab=live&classId=${encodeURIComponent(notifData.liveClassId)}` : '/');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          try {
            client.postMessage({
              type: 'OPEN_LIVE_CLASS',
              url: targetUrl,
              liveClassId: notifData.liveClassId || null,
            });
          } catch (e) {}
          if ('navigate' in client && targetUrl !== '/') {
            try {
              await client.navigate(targetUrl);
            } catch (e) {}
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// 5. Push Event: Handle server push notifications (supports both custom Web Push & FCM payloads)
self.addEventListener('push', (event) => {
  let raw = {};
  if (event.data) {
    try {
      raw = event.data.json();
    } catch (e) {
      raw = { body: event.data.text() };
    }
  }

  const notifPayload = raw.notification || {};
  const dataPayload = raw.data || {};
  const title = notifPayload.title || raw.title || dataPayload.title || 'HamroLms';
  const body = notifPayload.body || raw.body || dataPayload.body || 'New update available!';
  const liveClassId = dataPayload.liveClassId || '';
  const targetUrl = dataPayload.url || raw.url || (liveClassId ? `/?tab=live&classId=${encodeURIComponent(liveClassId)}` : '/');
  const tag = dataPayload.deliveryKey || raw.tag || (liveClassId ? `live-${liveClassId}` : `hamrolms-${Date.now()}`);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: notifPayload.icon || raw.icon || '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: false,
      data: {
        ...dataPayload,
        url: targetUrl,
        liveClassId,
      },
    })
  );
});
