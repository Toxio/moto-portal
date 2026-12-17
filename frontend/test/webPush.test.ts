import { afterEach, expect, it, vi } from 'vitest';
import { reconcilePushDevice } from '../src/lib/webPush';
import { getJson, requestApi } from '../src/lib/api';
import { isStandalonePwa } from '../src/lib/pwa';

vi.mock('../src/lib/api', () => ({ getJson: vi.fn(), requestApi: vi.fn() }));
vi.mock('../src/lib/language', () => ({ locale: 'uk' }));
vi.mock('../src/lib/pwa', () => ({
  applyUnreadAppBadge: async () => {},
  isStandalonePwa: vi.fn(),
}));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function setup(permission: NotificationPermission, installed = true, existing = false) {
  vi.mocked(isStandalonePwa).mockReturnValue(installed);
  const notifications = {
    permission,
    requestPermission: vi.fn(async () => {
      notifications.permission = 'granted';
      return 'granted';
    }),
  };
  const device = {
    endpoint: 'https://test.invalid/device',
    options: { applicationServerKey: new Uint8Array([1]).buffer },
    toJSON: () => ({}),
  };
  const manager = {
    getSubscription: async () => (existing ? device : null),
    subscribe: vi.fn(async () => device),
  };
  vi.stubGlobal('navigator', {
    serviceWorker: { ready: Promise.resolve({ pushManager: manager }) },
  });
  vi.stubGlobal('window', {
    isSecureContext: true,
    PushManager: {},
    Notification: notifications,
    caches: {},
  });
  vi.stubGlobal('Notification', notifications);
  const put = vi.fn();
  vi.stubGlobal('caches', {
    match: async () =>
      existing
        ? Response.json({ endpoint: device.endpoint, userId: 'owner', language: 'uk' })
        : undefined,
    open: async () => ({ put }),
  });
  const document = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('document', document);
  vi.mocked(getJson).mockResolvedValue({ enabled: existing, publicKey: 'AQ' });
  return { document, notifications, manager, put };
}
it('restores a granted installation, and skips writes for a matching device', async () => {
  const first = setup('granted');
  await reconcilePushDevice('owner', new AbortController().signal);
  expect(first.manager.subscribe).toHaveBeenCalledOnce();
  expect(requestApi).toHaveBeenCalledOnce();
  expect(first.put).toHaveBeenCalledOnce();
  const next = setup('granted', true, true);
  await reconcilePushDevice('owner', new AbortController().signal);
  expect(next.manager.subscribe).not.toHaveBeenCalled();
  expect(requestApi).toHaveBeenCalledTimes(1);
});
it('leaves ordinary browser tabs, signed-out users and denied permission alone', async () => {
  for (const [user, installed, permission] of [
    ['owner', false, 'default'],
    [null, true, 'default'],
    ['owner', true, 'denied'],
  ] as const) {
    const env = setup(permission, installed);
    await reconcilePushDevice(user, new AbortController().signal);
    expect(env.document.addEventListener).not.toHaveBeenCalled();
    expect(getJson).not.toHaveBeenCalled();
  }
});
it('asks on the first trusted gesture and registers after the OS grants permission', async () => {
  const env = setup('default');
  await reconcilePushDevice('owner', new AbortController().signal);
  const tap = env.document.addEventListener.mock.calls[0][1];
  tap({ isTrusted: false });
  expect(env.notifications.requestPermission).not.toHaveBeenCalled();
  expect(getJson).not.toHaveBeenCalled();
  tap({ isTrusted: true });
  expect(env.notifications.requestPermission).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(env.put).toHaveBeenCalledOnce());
  tap({ isTrusted: true });
  expect(env.notifications.requestPermission).toHaveBeenCalledTimes(1);
});
