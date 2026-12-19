import { createHash } from 'node:crypto';
import Fastify from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { afterEach, expect, it, vi } from 'vitest';
import {
  cleanInput,
  registerListingAi,
  simpleBudget,
  validateSuggestion,
} from '../src/listing-ai.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('parses a common price filter locally and keeps uncertain input for a separate decision', () => {
  expect(simpleBudget('хонда до 7000 долларов')).toEqual({
    tab: 'motorcycle',
    q: 'Honda',
    currency: 'USD',
    maxPrice: 7000,
  });
  expect(simpleBudget('хонда до 7000')).toBeUndefined();
  expect(cleanInput('Honda 2015, user@example.com, +380 67 123 4567')).not.toMatch(/example|380/);
  expect(validateSuggestion({ price: 6900 }, 'draft')).toEqual({});
  expect(() => validateSuggestion({ minYear: 2020, maxYear: 2016 }, 'search')).toThrow();
  expect(() => validateSuggestion({ ownerId: 'another' }, 'draft')).toThrow();
});
const bikePart = {
  findMany: async () => [
    { id: 'instrument-cluster', name: 'Приборная панель', nameUk: 'Панель приладів' },
  ],
};
it.each([
  ['нужна приборка на Хонду СБ600', { tab: 'parts', part: 'instrument-cluster', q: 'Honda CB600' }],
  ['покрышки', { tab: 'parts', q: 'шин', qAlt: 'покрыш' }],
  ['потрібні мотоботи', { tab: 'gear', gearKind: 'boots' }],
  ['шолом M', { tab: 'gear', gearKind: 'helmet', gearSizes: 'M' }],
])(
  'interprets short marketplace requests through the search endpoint: %s',
  async (text, filters) => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only');
    vi.stubEnv('AI_SEARCH_ENABLED', 'true');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          status: 'completed',
          output: [
            { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ ...filters, keywordUse: 'product' }) }] },
          ],
        }),
      ),
    );
    const app = Fastify();
    registerListingAi(
      app,
      {
        bikePart,
        $queryRaw: vi.fn().mockResolvedValue([{ attempts: 1 }]),
      } as unknown as PrismaClient,
      { get: vi.fn() },
    );
    try {
      const res = await app.inject({ method: 'POST', url: '/api/v1/ai/search', payload: { text } });
      expect(res.json()).toEqual(filters);
    } finally {
      await app.close();
    }
  },
);

it('uses the server key, applies shared limits, and falls back when the provider fails', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-only');
  vi.stubEnv('AI_SEARCH_ENABLED', 'true');
  const db = { bikePart, $queryRaw: vi.fn().mockResolvedValue([{ attempts: 1 }]) };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: '{"tab":"motorcycle","maxPrice":7000,"currency":"USD"}',
              },
            ],
          },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const app = Fastify();
  registerListingAi(app, db as unknown as PrismaClient, { get: vi.fn() });
  try {
    const search = (text: string) =>
      app.inject({ method: 'POST', url: '/api/v1/ai/search', payload: { text } });
    expect((await search('хонда')).json()).toEqual({});
    expect((await search('хонда до $7000')).json().maxPrice).toBe(7000);
    for (const text of ['потрібен харлей девідсон', 'мне нужен харлей дэвидсон']) {
      expect((await search(text)).json()).toEqual({ tab: 'motorcycle', q: 'Harley-Davidson' });
    }
    expect((await search('шукаю харлей девідсон до $7000')).json()).toEqual({
      tab: 'motorcycle',
      q: 'Harley-Davidson',
      maxPrice: 7000,
      currency: 'USD',
    });
    expect((await search('шукаю хонду')).json()).toEqual({ tab: 'motorcycle', q: 'Honda' });
    expect((await search('ищу ямаху до $5000')).json()).toEqual({
      tab: 'motorcycle',
      q: 'Yamaha',
      currency: 'USD',
      maxPrice: 5000,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(db.$queryRaw).not.toHaveBeenCalled();
    const text = 'шукаю мотоцикл бюджет до 7000';
    expect((await search(text)).json()).toEqual({ tab: 'motorcycle', maxPrice: 7000 });
    expect(JSON.parse(fetch.mock.calls[0][1].body).input).toMatch(/JSON/);
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    expect(db.$queryRaw.mock.calls[0].at(-1)).toBe(20);
    expect((await search(text)).statusCode).toBe(503);
    db.$queryRaw.mockResolvedValueOnce([{ attempts: 1 }]).mockResolvedValueOnce([]);
    expect((await search(text)).statusCode).toBe(429);
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.stubEnv('AI_DRAFT_ENABLED', 'true');
    const guest = await app.inject({
      method: 'POST',
      url: '/api/v1/listing-drafts/other/ai-suggestions',
      payload: { text: 'Honda 2015', version: 0 },
    });
    expect(guest.statusCode).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    await app.close();
  }
});

it('previews fields only for the owner and current revision and excludes contacts from the provider input', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-only');
  vi.stubEnv('AI_DRAFT_ENABLED', 'true');
  const account = 'f'.repeat(64);
  const fields = {
    brand: 'Honda',
    title: 'Honda VFR',
    category: 'Круїзер',
    drive: 'Цепь',
    price: 6900,
    currency: 'USD',
  };
  const fetch = vi.fn().mockImplementation(async () =>
    Response.json({
      status: 'completed',
      output: [
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(fields) }] },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const owned = { version: 2, status: 'active', fields: { type: 'motorcycle' } };
  const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(owned);
  const db = {
    session: { findFirst: async () => ({ userId: 'owner' }) },
    listingDraft: { findFirst },
    media: { findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValue({ id: 'photo' }) },
    motorcycleType: {
      findMany: async () => [{ id: 'cruiser', label: 'Круизер', labelUk: 'Круїзер' }],
    },
    motorcycleBrand: { findFirst: async () => ({ name: 'Honda' }) },
    $queryRaw: vi.fn().mockResolvedValue([{ attempts: 1 }]),
  };
  const app = Fastify();
  const storage = { get: vi.fn().mockResolvedValue(Buffer.from('test image')) };
  registerListingAi(app, db as unknown as PrismaClient, storage);
  try {
    const send = (version: number, photoId?: string, language = 'uk') =>
      app.inject({
        method: 'POST',
        url: '/api/v1/listing-drafts/testdraft/ai-suggestions',
        headers: {
          cookie: 'la_moto_account=' + account,
          'accept-language': language,
          'x-csrf-token': createHash('sha256')
            .update('csrf:' + account)
            .digest('hex'),
        },
        payload: { version, photoId, text: photoId ? '' : 'Honda VFR 6900 USD user@example.com' },
      });
    expect((await send(2)).statusCode).toBe(404);
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: 'testdraft', ownerId: 'owner' });
    expect((await send(1)).statusCode).toBe(409);
    expect(fetch).not.toHaveBeenCalled();
    expect((await send(2)).json()).toEqual({ ...fields, category: 'cruiser' });
    expect(db.$queryRaw.mock.calls[0].at(-1)).toBe(10);
    expect(fetch.mock.calls[0][1].body).not.toContain('example.com');
    const photoId = '05a004a1-fab5-42ec-9a19-2909f43c2828';
    expect((await send(2, photoId)).statusCode).toBe(404);
    expect(storage.get).not.toHaveBeenCalled();
    expect((await send(2, photoId)).json()).toEqual({
      brand: 'Honda',
      title: 'Honda VFR',
      category: 'cruiser',
      drive: 'Цепь',
    });
    expect(db.media.findFirst).toHaveBeenCalledWith({
      where: { id: photoId, draftId: 'testdraft', status: 'ready' },
      select: { id: true },
    });
    expect(storage.get).toHaveBeenCalledWith(photoId, 'main');
    const content = JSON.parse(fetch.mock.calls[1][1].body).input[0].content;
    expect(content[0].text).toMatch(/JSON/);
    expect(content[1]).toMatchObject({ type: 'input_image', detail: 'high' });
    expect(content[0].text).toContain('українською мовою');
    expect((await send(2, photoId, 'ru')).statusCode).toBe(200);
    expect(JSON.parse(fetch.mock.calls[2][1].body).input[0].content[0].text).toContain(
      'на русском языке',
    );
  } finally {
    await app.close();
  }
});
