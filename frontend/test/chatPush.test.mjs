import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = await readFile(new URL('../public/chat-push.js', import.meta.url), 'utf8');

test('a background push starts the badge before displaying its notification', async () => {
  const calls = [];
  const handlers = {};
  const records = new Map();
  let finishBanner;
  const banner = new Promise((resolve) => {
    finishBanner = resolve;
  });
  vm.runInNewContext(script, {
    Response,
    caches: {
      match: async () => Response.json({ userId: 'owner', language: 'uk' }),
      open: async () => ({
        match: async (key) => records.get(key)?.clone(),
        put: async (key, value) => records.set(key, value),
      }),
    },
    self: {
      addEventListener: (type, listener) => {
        handlers[type] = listener;
      },
      navigator: { setAppBadge: async (count) => calls.push(count) },
      registration: {
        showNotification: () => {
          calls.push('banner');
          return banner;
        },
      },
    },
  });
  const push = (snapshotAt, unreadCount, recipientId = 'owner') => {
    let lifetime;
    const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    handlers.push({
      data: {
        json: () => ({
          type: 'chat-message',
          chatId: id,
          messageId: id,
          recipientId,
          snapshotAt,
          unreadCount,
        }),
      },
      waitUntil: (promise) => {
        lifetime = promise;
      },
    });
    return lifetime;
  };
  const first = push(10, 3);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [3, 'banner']);
  finishBanner();
  await first;
  await push(9, 2);
  await push(11, 5, 'other');
  assert.deepEqual(calls, [3, 'banner', 'banner']);
});
