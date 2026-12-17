import { getJson, requestApi } from './api';
import { locale } from './language';
import { applyUnreadAppBadge, isStandalonePwa } from './pwa';

const path = '/api/v1/me/push-subscription';
// Also read by the push handler when the installed app is closed.
const bindingCache = 'la-moto-private-push-v1';
const bindingKey = '/.la-moto/push-device';

type Binding = { userId: string; endpoint: string; language: string };

export function supportsWebPush() {
  return (
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    'caches' in window
  );
}

async function readBinding(): Promise<Binding | undefined> {
  const response = await caches.match(bindingKey, { cacheName: bindingCache });
  return response?.json();
}

async function saveBinding(userId: string, subscription: PushSubscription) {
  const cache = await caches.open(bindingCache);
  await cache.put(
    bindingKey,
    Response.json({ userId, endpoint: subscription.endpoint, language: locale }),
  );
}

function saveSubscription(subscription: PushSubscription, signal: AbortSignal) {
  return requestApi(path, {
    method: 'PUT',
    body: JSON.stringify(subscription.toJSON()),
    headers: { 'Content-Type': 'application/json' },
    signal,
  });
}

function matchesKey(subscription: PushSubscription, key: string | null) {
  const current = subscription.options.applicationServerKey;
  if (!current || !key) return false;
  return (
    btoa(String.fromCharCode(...new Uint8Array(current))).replace(/=+$/, '') ===
    key.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  );
}

// The OS owns notification permission. An installed app asks on a real tap,
// while an existing grant can be used immediately without another prompt.
let promptedThisLaunch = false;

export async function reconcilePushDevice(userId: string | null, signal: AbortSignal) {
  if (!supportsWebPush()) return;
  let binding = await readBinding();
  signal.throwIfAborted();
  if (binding && binding.userId !== userId) {
    await caches.delete(bindingCache);
    binding = undefined;
    const registration = await navigator.serviceWorker.getRegistration();
    signal.throwIfAborted();
    for (const notification of (await registration?.getNotifications?.()) ?? [])
      notification.close();
  }
  if (!userId || (!isStandalonePwa() && !binding)) return;
  const ownerId = userId;
  async function synchronize() {
    signal.throwIfAborted();
    if (Notification.permission !== 'granted') return;
    await applyUnreadAppBadge().catch(() => {});
    signal.throwIfAborted();
    const [config, registration] = await Promise.all([
      getJson(path, signal),
      navigator.serviceWorker.ready,
    ]);
    signal.throwIfAborted();
    if (!config.publicKey) return;
    let subscription = await registration.pushManager.getSubscription();
    signal.throwIfAborted();
    if (subscription && !matchesKey(subscription, config.publicKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    signal.throwIfAborted();
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: config.publicKey,
    });
    signal.throwIfAborted();
    const sameDevice = binding?.userId === ownerId && binding.endpoint === subscription.endpoint;
    if (!config.enabled || !sameDevice) {
      await saveSubscription(subscription, signal);
      signal.throwIfAborted();
    }
    if (!sameDevice || binding?.language !== locale) await saveBinding(ownerId, subscription);
  }
  if (Notification.permission === 'granted') {
    await synchronize();
  } else if (isStandalonePwa() && Notification.permission === 'default' && !promptedThisLaunch) {
    function onTap(event: MouseEvent) {
      if (!event.isTrusted || signal.aborted || promptedThisLaunch) return;
      document.removeEventListener('click', onTap, true);
      promptedThisLaunch = true;
      // Invoke synchronously inside the gesture, before any network or storage call.
      void Notification.requestPermission()
        .then((permission) => {
          if (permission === 'granted' && !signal.aborted) return synchronize();
        })
        .catch(() => {});
    }
    document.addEventListener('click', onTap, { capture: true, signal });
  }
}
