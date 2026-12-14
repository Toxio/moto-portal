import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { registerAnalytics } from '../src/analytics.js';

const origin = 'https://www.lamoto.com.ua';
const db = new PrismaClient();
const app = Fastify();
vi.stubEnv('POSTHOG_PROJECT_TOKEN', 'test-project');
registerAnalytics(app, db, origin);
vi.unstubAllEnvs();
afterAll(() => app.close());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const browser = '3b725eef-2f60-4431-93ef-a8b1478e43bc';
function submit(event: string, extra = {}, from = origin, cookie = '') {
  return app.inject({
    method: 'POST',
    url: '/api/v1/analytics/events',
    headers: { origin: from, cookie, 'user-agent': 'private device' },
    payload: { browser, event, acquisition_source: 'direct', ...extra },
  });
}

test('sends a coarse public page with the same browser identity on repeat views', async () => {
  const capture = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'));
  vi.stubGlobal('fetch', capture);
  for (let i = 0; i < 2; i++) {
    expect((await submit('$pageview', { section: 'listing', phone: 'secret' })).statusCode).toBe(
      204,
    );
  }
  for (const [, init] of capture.mock.calls) {
    const data = JSON.parse(String(init?.body));
    expect(data.properties.distinct_id).toBe(browser);
    expect(data.properties.$current_url).toBe(origin + '/listings/:id');
    expect(JSON.stringify(init)).not.toMatch(/secret|private device/);
  }
  expect(capture).toHaveBeenCalledTimes(2);
  expect((await submit('unexpected')).statusCode).toBe(400);
  expect((await submit('listing_viewed', {}, 'https://elsewhere.test')).statusCode).toBe(403);
  expect(capture).toHaveBeenCalledTimes(2);
});

test('counts one signed-in account on two devices and ignores a guest account event', async () => {
  const capture = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'));
  vi.stubGlobal('fetch', capture);
  vi.spyOn(db.session, 'findFirst').mockResolvedValue({ userId: 'private-account' } as never);
  await submit('account_active');
  expect(capture).not.toHaveBeenCalled();
  for (const device of [browser, '14df5703-0ecd-401f-9f4f-289ba2312472']) {
    expect(
      (
        await submit(
          'account_active',
          { browser: device },
          origin,
          'la_moto_account=' + 'a'.repeat(64),
        )
      ).statusCode,
    ).toBe(204);
  }
  const ids = capture.mock.calls.map(
    ([, init]) => JSON.parse(String(init?.body)).properties.distinct_id,
  );
  expect(ids).toHaveLength(2);
  expect(ids[0]).toMatch(/^account-[a-f0-9]{64}$/);
  expect(ids[0]).toBe(ids[1]);
});

test('sends only coarse platform and block labels and accepts existing clients', async () => {
  const capture = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'));
  vi.stubGlobal('fetch', capture);
  for (const [platform, expected] of [
    ['ios', 'mobile'],
    ['android', 'mobile'],
    ['desktop', 'desktop'],
  ]) {
    expect((await submit('home_block_viewed', { home_block: 'map', platform })).statusCode).toBe(
      204,
    );
    const props = JSON.parse(String(capture.mock.lastCall?.[1]?.body)).properties;
    expect(props).toMatchObject({ platform, device_type: expected, home_block: 'map' });
    expect(JSON.stringify(props)).not.toContain('private device');
  }
  expect((await submit('home_block_clicked', { home_block: 'arbitrary text' })).statusCode).toBe(
    400,
  );
  expect((await submit('$pageview', { section: 'community_chat' })).statusCode).toBe(204);
  expect(JSON.parse(String(capture.mock.lastCall?.[1]?.body)).properties.$pathname).toBe(
    '/profile/messages',
  );
});

test('links publications to buyer actions without forwarding raw identifiers or search text', async () => {
  const capture = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'));
  vi.stubGlobal('fetch', capture);
  for (const event of [
    'listing_published',
    'seller_contacted',
    'premium_card_impression',
    'listing_card_opened',
  ]) {
    expect(
      (
        await submit(event, {
          listing_id: 'demo-listing',
          listing_tier: 'premium',
          placement: 'catalog',
        })
      ).statusCode,
    ).toBe(204);
  }
  const ids = capture.mock.calls.map(
    ([, init]) => JSON.parse(String(init?.body)).properties.listing_id,
  );
  expect(new Set(ids).size).toBe(1);
  expect(ids[0]).toMatch(/^[a-f0-9]{64}$/);
  expect(
    (
      await submit('search_completed', {
        search_area: 'part',
        search_outcome: 'empty',
        q: 'private query',
      })
    ).statusCode,
  ).toBe(204);
  expect(String(capture.mock.lastCall?.[1]?.body)).not.toContain('private query');
  expect((await submit('search_completed', { search_area: 'private query' })).statusCode).toBe(400);
});
