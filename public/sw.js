/* Attila Catering — phone notifications only. No offline cache of data. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let p;
  try { p = event.data?.json(); } catch { return; }
  if (!p || typeof p.title !== 'string') return;
  event.waitUntil(self.registration.showNotification(p.title, {
    body: typeof p.body === 'string' ? p.body : '',
    icon: '/icon-192.png', badge: '/icon-192.png', tag: 'catering-' + (p.id ?? ''), data: {url: typeof p.url === 'string' && p.url.startsWith('/') ? p.url : '/#home'},
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const c of windows) if (new URL(c.url).origin === self.location.origin) { await c.focus(); return; }
    await self.clients.openWindow(event.notification.data?.url ?? '/');
  })());
});
