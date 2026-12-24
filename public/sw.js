// HamroLms - High-Speed Offline-Ready PWA Service Worker
const CACHE_NAME = 'hamrolms-pwa-v50';
const API_CACHE_NAME = 'hamrolms-api-v1';
const FONT_CACHE_NAME = 'hamrolms-fonts-v1';
const OFFLINE_URL = '/offline.html';
const APP_SHELL_URL = '/';
const CORE_SHELL_ASSETS = [
  APP_SHELL_URL,
  OFFLINE_URL,
  '/manifest.json',
  '/logo.webp',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];
const STATIC_ASSETS = [
  '/institute-logo.webp',
  '/institute-logo-512.webp',
  '/pwa-icon.svg',
  '/pwa-48x48.png',
  '/pwa-72x72.png',
  '/pwa-96x96.png',
  '/pwa-128x128.png',
  '/pwa-144x144.png',
  '/pwa-152x152.png',
  '/pwa-256x256.png',
  '/pwa-384x384.png',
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

// 1. Install Event: Pre-cache critical app shell immediately so offline works right away
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        await cache.addAll(CORE_SHELL_ASSETS);
      } catch {
        await Promise.allSettled(
          CORE_SHELL_ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: 'reload' })).catch(() => {})
          )
        );
      }
      // Non-blocking warmup of remaining icons & catalog so install never times out
      Promise.allSettled(
        STATIC_ASSETS.map((asset) => cache.add(asset).catch(() => {}))
      ).catch(() => {});
      fetch('/api/public-catalog')
        .then(async (resp) => {
          if (resp && resp.ok && !resp.redirected) {
            const apiCache = await caches.open(API_CACHE_NAME);
            await apiCache.put('/api/public-catalog', resp.clone());
          }
        })
        .catch(() => {});
    }).then(() => self.skipWaiting())
  );
});

// 2. Activate Event: Clean old app shell caches, enable navigation preload & take immediate control
self.addEventListener('activate', (event) => {
  const KEEP_CACHES = new Set([CACHE_NAME, API_CACHE_NAME, FONT_CACHE_NAME]);
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames.map((cache) => {
          if (!KEEP_CACHES.has(cache)) {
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

// Helper: Handle Google Fonts with Stale-While-Revalidate
function handleFontRequest(event) {
  event.respondWith(
    caches.open(FONT_CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      const networkFetch = fetch(event.request)
        .then((resp) => {
          if (resp && (resp.ok || resp.type === 'opaque')) {
            cache.put(event.request, resp.clone()).catch(() => {});
          }
          return resp;
        })
        .catch(() => cached || Response.error());
      return cached || networkFetch;
    })
  );
}

// Helper: Refresh cached public catalog (used by Background Sync & Periodic Sync)
async function refreshPublicCatalogCache() {
  try {
    const resp = await fetch('/api/public-catalog', { cache: 'no-store' });
    if (resp && resp.ok && !resp.redirected) {
      const cache = await caches.open(API_CACHE_NAME);
      await cache.put('/api/public-catalog', resp.clone());
    }
  } catch {}
}

// 3. Fetch Event: Full offline support + Network-First HTML/catalog + Cache-First hashed bundles
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.cache === 'only-if-cached' && event.request.mode !== 'same-origin') return;

  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;

  // Allow offline caching for Google Fonts
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    handleFontRequest(event);
    return;
  }

  if (url.origin !== location.origin) return;
  if (url.hostname.startsWith('ais-dev-')) return;
  if (url.pathname.endsWith('sw.js') || url.pathname.endsWith('firebase-messaging-sw.js')) return;
  if (url.pathname.startsWith('/.well-known/')) return;
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.ts')
  ) {
    return;
  }

  // A. Public Catalog API (Network-First with offline cache fallback)
  if (url.pathname === '/api/public-catalog') {
    event.respondWith(
      caches.open(API_CACHE_NAME).then(async (cache) => {
        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
            cache.put('/api/public-catalog', networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch {
          const cached = await cache.match('/api/public-catalog');
          if (cached) return cached;
          return new Response(
            JSON.stringify({ courses: [], offline: true, liveFetched: false }),
            { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
          );
        }
      })
    );
    return;
  }

  // B. Public Media API (Stale-While-Revalidate for offline thumbnails & logo)
  const isPublicMediaApi = url.pathname.startsWith('/api/media/');
  if (url.pathname.startsWith('/api/') && !isPublicMediaApi) return;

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
              cache.put(event.request, networkResponse.clone()).catch(() => {});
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

  // C. HTML Page Navigation requests (Network-First, caches app shell for full offline use, falls back to / then /offline.html)
  const isNavigation =
    event.request.mode === 'navigate' ||
    event.request.destination === 'document' ||
    (event.request.headers.get('accept') && event.request.headers.get('accept').includes('text/html'));

  if (isNavigation) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const preloadResponse = await event.preloadResponse;
          const networkResponse = preloadResponse || (await fetch(event.request, { cache: 'no-store' }));
          if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
            const ct = (networkResponse.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html')) {
              const cloneForRoute = networkResponse.clone();
              cache.put(event.request, cloneForRoute).catch(() => {});
              if (url.pathname === '/' || url.pathname === '/index.html') {
                cache.put(APP_SHELL_URL, networkResponse.clone()).catch(() => {});
              }
            }
          }
          return networkResponse;
        } catch {
          const cachedRoute = await cache.match(event.request);
          if (cachedRoute) return cachedRoute;
          const cachedShell = await cache.match(APP_SHELL_URL);
          if (cachedShell) return cachedShell;
          const offlineFallback = await cache.match(OFFLINE_URL);
          if (offlineFallback) return offlineFallback;
          return new Response(
            '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline - HamroLms</title></head><body style="background:#000;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center"><div><h1>Offline</h1><p>Please check your internet connection.</p></div></body></html>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  // D. Hashed Vite Code & Style Assets (/assets/*.js, /assets/*.css) - Cache-First; unhashed JS/CSS - Network-First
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
            cache.put(event.request, networkResponse.clone()).catch(() => {});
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

  // E. Strict Static Assets Only (Images, Fonts, Manifest, Static HTML like offline.html)
  const isStaticFileExt = /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json|html)$/i.test(url.pathname);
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
            (url.pathname.endsWith('.html') || !contentType.includes('text/html')) &&
            url.origin === location.origin
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone).catch(() => {}));
          }
          return networkResponse;
        });

      if (cachedResponse) {
        event.waitUntil(fetchFresh().catch(() => {}));
        return cachedResponse;
      }

      return fetchFresh().catch(() => Response.error());
    })
  );
});

// 4. Message Event: Allow client to trigger instant SW activation or warm catalog cache
self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (type === 'REFRESH_CATALOG') {
    event.waitUntil(refreshPublicCatalogCache());
  }
});

// 5. Background Sync & Periodic Background Sync: Keep offline catalog fresh when back online
self.addEventListener('sync', (event) => {
  if (event.tag === 'hamrolms-sync-catalog') {
    event.waitUntil(refreshPublicCatalogCache());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'hamrolms-refresh-catalog') {
    event.waitUntil(refreshPublicCatalogCache());
  }
});

// 6. Notification Click Event: Focus or open the app at the exact Live Class route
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

// 7. Push Event: Handle server push notifications (supports both custom Web Push & FCM payloads)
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
