/**
 * VSG Connect Unified Service Worker
 *
 * Single authoritative service worker handling:
 *  1. Responsible static app-shell & brand asset caching (NEVER caches /api/*,
 *     Firebase Auth, Firestore, or authenticated/private responses).
 *  2. Offline navigation fallback (/offline.html) when unreachable.
 *  3. Firebase Cloud Messaging / Web Push background notification display with
 *     tag-based deduplication so foreground listeners never double-alert.
 *  4. Secure notificationclick handling: validates internal paths, reuses and
 *     focuses an existing VSG Connect tab, or opens a new window.
 *
 * Do NOT register a competing service worker (such as firebase-messaging-sw.js).
 */

const CACHE_VERSION = 'vsg-connect-static-v3';
const OFFLINE_FALLBACK_URL = '/offline.html';

const PRECACHE_URLS = [
  OFFLINE_FALLBACK_URL,
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/assets/aistudio/1000090473_62f680a5.png',
];

const NEVER_CACHE_HOST_SUFFIXES = [
  'googleapis.com',
  'firebaseio.com',
  'firebaseapp.com',
  'firebasestorage.app',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firestore.googleapis.com',
  'fcm.googleapis.com',
  'fcmregistrations.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'google-analytics.com',
  'googletagmanager.com',
];

function isSensitiveOrDynamicRequest(url) {
  if (url.pathname.startsWith('/api/')) return true;
  if (url.pathname === '/sw.js') return true;
  if (
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/superadmin') ||
    url.pathname.startsWith('/staff') ||
    url.pathname.startsWith('/business') ||
    url.pathname.startsWith('/profile')
  ) {
    return true;
  }
  if (
    url.pathname.startsWith('/@vite/') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/@id/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/src/') ||
    url.search.includes('t=') ||
    url.search.includes('v=')
  ) {
    return true;
  }
  const host = url.hostname.toLowerCase();
  if (url.origin !== self.location.origin) {
    // Let the browser natively fetch & cache external fonts/CDNs without SW interception
    return true;
  }
  for (const suffix of NEVER_CACHE_HOST_SUFFIXES) {
    if (host === suffix || host.endsWith('.' + suffix)) {
      return true;
    }
  }
  return false;
}

function isCacheableStaticAsset(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (isSensitiveOrDynamicRequest(url)) return false;

  const dest = request.destination;
  if (dest === 'style' || dest === 'script' || dest === 'image' || dest === 'font' || dest === 'manifest') {
    return true;
  }

  return /\.(?:js|css|png|jpg|jpeg|webp|gif|svg|ico|woff2?|webmanifest)$/i.test(url.pathname);
}

function isValidAssetMimeType(request, url, response) {
  if (!response || response.status !== 200) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const path = url.pathname.toLowerCase();
  const dest = request.destination;

  // Never allow SPA HTML fallbacks to masquerade as CSS, JS, images, or fonts.
  if (contentType.includes('text/html')) return false;

  if (dest === 'style' || path.endsWith('.css')) {
    return contentType.includes('text/css');
  }
  if (dest === 'script' || path.endsWith('.js') || path.endsWith('.mjs')) {
    return contentType.includes('javascript') || contentType.includes('ecmascript');
  }
  if (dest === 'image' || /\.(?:png|jpe?g|webp|gif|svg|ico)$/i.test(path)) {
    return contentType.startsWith('image/');
  }
  if (dest === 'font' || /\.woff2?$/i.test(path)) {
    return contentType.includes('font') || contentType.includes('octet-stream');
  }
  if (dest === 'manifest' || path.endsWith('.webmanifest')) {
    return contentType.includes('manifest') || contentType.includes('json');
  }
  return true;
}

/**
 * Validates that a notification click target stays strictly on the same origin
 * and resolves to a safe relative internal path.
 */
function sanitizeNotificationTarget(rawTarget) {
  if (typeof rawTarget !== 'string') return '/';
  const trimmed = rawTarget.trim();
  if (!trimmed) return '/';
  if (trimmed.startsWith('javascript:') || trimmed.startsWith('data:') || trimmed.startsWith('vbscript:')) {
    return '/';
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (/[\s<>"]/.test(trimmed)) return '/';
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) return '/';
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return '/';
  }
}

function sanitizeImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((assetUrl) =>
            cache.add(new Request(assetUrl, { cache: 'reload' })),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION && key.startsWith('vsg-connect-'))
            .map((oldKey) => caches.delete(oldKey)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept non-http(s) schemes (chrome-extension://, etc.)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never cache /api/*, auth, Firestore, FCM, or portal routes
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  // Navigation requests: always bypass HTTP cache for HTML shell so asset hashes stay fresh
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          const offlinePage = await cache.match(OFFLINE_FALLBACK_URL);
          if (offlinePage) return offlinePage;
          return new Response('Offline — VSG Connect', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }),
    );
    return;
  }

  if (!isCacheableStaticAsset(request, url)) return;

  // Cache-first with strict MIME validation so HTML fallbacks can never poison CSS/JS entries
  event.respondWith(
    caches.match(request).then((cached) => {
      const validCached = cached && isValidAssetMimeType(request, url, cached) ? cached : null;
      if (cached && !validCached) {
        caches.open(CACHE_VERSION).then((cache) => cache.delete(request)).catch(() => {});
      }

      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic' && isValidAssetMimeType(request, url, response)) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => validCached || Response.error());

      return validCached || networkFetch;
    }),
  );
});

/**
 * Push notification display (FCM Web Push payloads).
 * Coordinates with the foreground app window: if a visible focused client is
 * already open, posts a message to let the app handle deduped in-app display.
 */
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'VSG Connect', body: event.data.text() } };
  }

  const notif = payload && typeof payload.notification === 'object' ? payload.notification : {};
  const data = payload && typeof payload.data === 'object' ? payload.data : {};

  const title =
    (typeof data.title === 'string' && data.title.trim()) ||
    (typeof notif.title === 'string' && notif.title.trim()) ||
    'VSG Connect';

  const body =
    (typeof data.body === 'string' && data.body.trim()) ||
    (typeof notif.body === 'string' && notif.body.trim()) ||
    '';

  const category = typeof data.category === 'string' ? data.category : 'system';
  const destination = sanitizeNotificationTarget(data.url || data.destination || '/');
  const notificationId =
    (typeof data.notificationId === 'string' && data.notificationId.trim()) ||
    (typeof data.id === 'string' && data.id.trim()) ||
    '';
  const tag = notificationId ? `vsg-notif-${notificationId}` : `vsg-cat-${category}`;
  const image = sanitizeImageUrl(data.image || notif.image);

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const hasFocusedClient = allClients.some((c) => c.visibilityState === 'visible' && c.focused);

      // Notify open tabs so foreground UI can deduplicate cleanly
      for (const client of allClients) {
        client.postMessage({
          type: 'VSG_PUSH_RECEIVED',
          payload: {
            notificationId,
            title,
            body,
            category,
            url: destination,
            image,
            displayedBySw: !hasFocusedClient,
          },
        });
      }

      if (hasFocusedClient) {
        // Avoid duplicating system banner when active VSG Connect tab is focused
        return;
      }

      await self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        image,
        tag,
        renotify: Boolean(notificationId),
        data: {
          notificationId,
          category,
          url: destination,
        },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawData = event.notification && event.notification.data ? event.notification.data : {};
  const destination = sanitizeNotificationTarget(rawData.url || '/');
  const notificationId = typeof rawData.notificationId === 'string' ? rawData.notificationId : '';

  event.waitUntil(
    (async () => {
      const targetUrl = new URL(destination, self.location.origin).toString();
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

      for (const client of allClients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          await client.focus();
          client.postMessage({
            type: 'VSG_NOTIFICATION_CLICKED',
            payload: {
              notificationId,
              url: destination,
            },
          });
          if ('navigate' in client && client.url !== targetUrl) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // Tab message handler handles SPA section routing cleanly
            }
          }
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })(),
  );
});
