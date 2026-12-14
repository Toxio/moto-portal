import { getJson, requestApi } from './api';
import { locale } from './language';
import { applyUnreadAppBadge } from './pwa';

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

export async function devicePushState(userId: string, signal: AbortSignal) {
  const [config, registration, binding] = await Promise.all([
    getJson(path, signal),
    navigator.serviceWorker.ready,
    readBinding(),
  ]);
  const subscription = await registration.pushManager.getSubscription();
  const enabled =
    config.enabled &&
    binding?.userId === userId &&
    !!subscription &&
    subscription.endpoint === binding.endpoint &&
    matchesKey(subscription, config.publicKey) &&
    Notification.permission === 'granted';
  return { registration, publicKey: config.publicKey, enabled };
}

export async function enableDevicePush(
  userId: string,
  registration: ServiceWorkerRegistration,
  key: string,
  signal: AbortSignal,
) {
  // Start the permission prompt in the user's click handler (required on iOS).
  const permission =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
  if (permission !== 'granted') return false;
  signal.throwIfAborted();
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !matchesKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  signal.throwIfAborted();
  await saveSubscription(subscription, signal);
  signal.throwIfAborted();
  await saveBinding(userId, subscription);
  // iOS may have withheld the previously fetched count until this permission grant.
  await applyUnreadAppBadge().catch(() => {});
  return true;
}

export async function disableDevicePush(
  registration: ServiceWorkerRegistration,
  signal: AbortSignal,
) {
  await requestApi(path, { method: 'DELETE', signal });
  await caches.delete(bindingCache);
  const subscription = await registration.pushManager.getSubscription();
  await subscription?.unsubscribe();
  for (const notification of (await registration.getNotifications?.()) ?? []) notification.close();
}

// Runs on account/language changes, never on a timer. An expired or replaced
// browser endpoint is registered again only for the opted-in device owner.
export async function reconcilePushDevice(userId: string | null, signal: AbortSignal) {
  if (!supportsWebPush()) return;
  const binding = await readBinding();
  if (!binding || signal.aborted) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (signal.aborted) return;
  if (binding.userId !== userId) {
    await caches.delete(bindingCache);
    for (const notification of (await registration?.getNotifications?.()) ?? [])
      notification.close();
    return;
  }
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription || signal.aborted) return;
  if (subscription.endpoint !== binding.endpoint) await saveSubscription(subscription, signal);
  if (
    !signal.aborted &&
    (subscription.endpoint !== binding.endpoint || binding.language !== locale)
  )
    await saveBinding(userId, subscription);
}
