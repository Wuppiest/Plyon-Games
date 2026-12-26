// Benachrichtigungen (assets/meldungen.js, server/src/push.js). Läuft im Browser weiter, wenn die Seite zu ist, und macht sonst nichts: kein Zwischenspeicher, kein Offline-Modus.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { /* leer */ }
  // Es muss immer etwas erscheinen, sonst nimmt uns der Browser die Erlaubnis weg
  e.waitUntil(self.registration.showNotification(m.title || 'Plyon Games', { body: m.body || 'Es gibt etwas Neues', tag: m.tag || 'plyon', renotify: true, icon: 'assets/plyon-192.png?3', badge: 'assets/plyon-badge.png', lang: 'de', data: { hash: m.hash || '' } }));
});
// Antippen: offene Seite nach vorne holen und an die Stelle bringen, sonst eine neue aufmachen
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const hash = e.notification.data?.hash || '', home = self.registration.scope;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => c.frameType !== 'nested' && [home, home + 'index.html'].includes(c.url.split(/[?#]/)[0]));
    if (!open) return self.clients.openWindow(home + hash);
    const page = await open.focus().catch(() => open);
    if (hash) (page || open).postMessage({ type: 'plyon:hin', hash });
  })());
});
