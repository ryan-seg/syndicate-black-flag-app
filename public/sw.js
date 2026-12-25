const CACHE_NAME = 'alibi-v2.4.0';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/alibi-192-v4.png',
  './icons/alibi-notif-192-v5.png',
  './icons/alibi-badge-96-v5.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Alerts sent by the game server (arrive even when the app is closed or the phone is locked)
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Alibi';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || 'Something new is happening in your game.',
      icon: './icons/alibi-notif-192-v5.png',
      badge: './icons/alibi-badge-96-v5.png',
      tag: data.tag || 'alibi-update',
      renotify: true,
      data: { url: data.url || './' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(
    (event.notification.data && event.notification.data.url) || './',
    self.registration.scope
  ).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Reuse an open Alibi window if there is one; otherwise open the game
      const existing = clients.find((c) => c.url.startsWith(self.registration.scope));
      if (existing) {
        // An alert for a different game (e.g. "new game ready") must switch the window to it
        const wantGame = new URL(target).searchParams.get('game');
        const hasGame = new URL(existing.url).searchParams.get('game');
        if (wantGame && wantGame !== hasGame && 'navigate' in existing) {
          return existing.navigate(target).then((c) => (c || existing).focus());
        }
        return existing.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  const isFreshAsset =
    url.origin === self.location.origin &&
    (url.pathname.endsWith('/manifest.webmanifest') ||
      url.pathname.endsWith('/apple-touch-icon.png') ||
      url.pathname.includes('/icons/'));

  event.respondWith(
    fetch(event.request, isFreshAsset ? { cache: 'no-cache' } : undefined)
      .then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
