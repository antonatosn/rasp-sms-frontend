/* Service Worker for SMS messages PWA & Web Push (RFC 8291 / VAPID) */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'New SMS',
    body: 'You received a new text message.',
    phone_id: '',
    sender: '',
    tag: 'sms-inbox',
    url: '/',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: payload.tag || 'sms-inbox',
    renotify: true,
    vibrate: [180, 90, 180],
    data: {
      url: payload.url || '/',
      phone_id: payload.phone_id || '',
      sender: payload.sender || '',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title || 'New SMS', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const phoneId = data.phone_id || '';
  const sender = data.sender || '';
  const targetUrl =
    phoneId || sender
      ? `/?sim=${encodeURIComponent(phoneId)}&peer=${encodeURIComponent(sender)}`
      : data.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          const msg = {
            type: 'NOTIFICATION_CLICK',
            phone_id: phoneId,
            sender: sender,
            url: targetUrl,
          };
          try {
            client.postMessage(msg);
          } catch {}
          return client
            .focus()
            .then((focused) => {
              try {
                (focused || client).postMessage(msg);
              } catch {}
              return focused || client;
            })
            .catch(() => client);
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
