// Imported by the Workbox service worker so push can run with every window closed.
const bindingCache = 'la-moto-private-push-v1';
const bindingKey = '/.la-moto/push-device';
const badgeTimeKey = '/.la-moto/push-badge-time';
const chatUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function deviceBinding() {
  const response = await caches.match(bindingKey, { cacheName: bindingCache });
  return response?.json();
}

async function notify(message) {
  if (
    message?.type !== 'chat-message' ||
    !chatUuid.test(message.chatId) ||
    !chatUuid.test(message.messageId) ||
    !Number.isSafeInteger(message.unreadCount) ||
    message.unreadCount < 0 ||
    !Number.isSafeInteger(message.snapshotAt)
  )
    return;
  const binding = await deviceBinding();
  if (!binding || message.recipientId !== binding.userId) return;
  // Keep both operations alive for the full push event, including with no open windows.
  const cache = await caches.open(bindingCache).catch(() => undefined);
  const last = await cache
    ?.match(badgeTimeKey)
    .then((entry) => entry?.text())
    .catch(() => undefined);
  const badge = updateBadge(message, cache, last);
  const banner = self.registration.showNotification('La Moto', {
    body: binding.language === 'ru' ? 'Новое личное сообщение' : 'Нове особисте повідомлення',
    lang: binding.language,
    icon: '/pwa-192.png',
    tag: 'la-moto-message-' + message.messageId,
    data: { chatId: message.chatId, recipientId: binding.userId },
  });
  const results = await Promise.allSettled([banner, badge]);
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
  }
}

async function updateBadge(message, cache, last) {
  if (typeof self.navigator.setAppBadge !== 'function') return;
  if (last && message.snapshotAt < Number(last)) return;
  if (message.unreadCount === 0 && self.navigator.clearAppBadge)
    await self.navigator.clearAppBadge();
  else await self.navigator.setAppBadge(message.unreadCount);
  await cache?.put(badgeTimeKey, new Response(String(message.snapshotAt)));
}

// Serialize simultaneous deliveries so an older snapshot cannot overwrite a newer push badge.
let displaying = Promise.resolve();
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const message = event.data.json();
  displaying = displaying.catch(() => {}).then(() => notify(message));
  event.waitUntil(displaying);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const { chatId, recipientId } = event.notification.data ?? {};
      const binding = await deviceBinding();
      if (!binding || binding.userId !== recipientId || !chatUuid.test(chatId)) return;
      const url = new URL('/profile/messages/' + chatId, self.location.origin).href;
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const conversation = clients.find((client) => client.url === url);
      if (conversation) await conversation.focus();
      else await self.clients.openWindow(url);
    })(),
  );
});
