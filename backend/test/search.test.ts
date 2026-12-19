import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

describe.skipIf(!process.env.TEST_DATABASE_URL)('public listing search with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let partId: string | undefined;

  beforeAll(async () => {
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    app = await buildApp({ checkDatabase: db.check, prisma: db.prisma, logger: false });
    const part = await db.prisma.listing.create({
      data: {
        ownerId: 'demo-seller',
        type: 'part',
        title: 'Гальмівні колодки Yamaha',
        model: 'MT-07',
        partId: 'brakes',
        description: 'Передні, м’яка суміш.',
        price: 74.5,
        currency: 'EUR',
        condition: 'new',
        city: 'Київ',
        imageUrl: '/test-photo.webp',
      },
    });
    partId = part.id;
  });

  afterAll(async () => {
    if (partId) await db.prisma.listing.delete({ where: { id: partId } });
    await app?.close();
    await db?.prisma.$disconnect();
  });

  it('finds Ukrainian, Russian and Latin keywords across fields and links to the public card', async () => {
    const q = new URLSearchParams({ q: 'ГАЛЬМІВНІ mt-07 Київ' });
    const global = await app.inject('/api/v1/search?' + q);
    expect(global.statusCode).toBe(200);
    expect(global.json().items).toContainEqual({
      id: partId,
      type: 'listing',
      title: 'Гальмівні колодки Yamaha',
      subtitle: 'Київ',
      imageUrl: '/test-photo.webp',
      url: '/listings/' + partId,
    });
    const cards = await app.inject('/api/v1/search?' + q + '&view=cards');
    expect(cards.statusCode).toBe(200);
    expect(
      cards.json().items.find((item: { id: string }) => item.id === partId)?.card,
    ).toMatchObject({
      id: partId,
      type: 'part',
      imageUrl: '/test-photo.webp',
      price: 74.5,
      currency: 'EUR',
      city: 'Київ',
    });
    const catalog = await app.inject('/api/v1/listings?' + q + '&type=part&currency=EUR');
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json().items).toContainEqual(expect.objectContaining({ id: partId }));
    const otherCurrency = await app.inject('/api/v1/listings?' + q + '&currency=UAH');
    expect(otherCurrency.json().items).toEqual([]);
    const inflected = await app.inject(
      '/api/v1/search?' + new URLSearchParams({ q: 'шукаю ямаху' }),
    );
    expect(inflected.json().items).toContainEqual(expect.objectContaining({ id: 'l2' }));
    expect(inflected.json().items.map((item: { id: string }) => item.id)).not.toContain(partId);
    const wheel = await app.inject(
      '/api/v1/search?' + new URLSearchParams({ q: 'переднее Yamaha колес' }),
    );
    expect(wheel.json().items).toContainEqual(expect.objectContaining({ id: 'l12' }));
  });

  it('interprets a parts request when the only literal hit mentions brakes in its description', async () => {
    const bike = await db.prisma.listing.create({
      data: {
        ownerId: 'demo-seller', type: 'motorcycle', title: 'Yamaha YZF-R1',
        description: 'Нові гальма, готовий для поїздок.', price: 7300,
        currency: 'USD', condition: 'used', city: 'Запоріжжя', imageUrl: '/bike.webp',
      },
    });
    const provider = vi.fn(async () => Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text',
        text: JSON.stringify({ tab: 'parts', part: 'brakes', q: 'Yamaha', keywordUse: 'product' }),
      }] }],
    }));
    vi.stubEnv('AI_SEARCH_ENABLED', 'true');
    vi.stubEnv('OPENAI_API_KEY', 'local-test');
    vi.stubGlobal('fetch', provider);
    const query = new URLSearchParams({ q: 'гальма для ямахи' });
    try {
      const literal = (await app.inject('/api/v1/listings?' + query)).json();
      expect(literal.items).toContainEqual(expect.objectContaining({ id: bike.id }));
      expect(literal.items).not.toContainEqual(expect.objectContaining({ id: partId }));
      const page = (await app.inject('/api/v1/search?view=cards&' + query)).json();
      expect(provider).toHaveBeenCalledTimes(1);
      expect(page.items).toContainEqual(expect.objectContaining({ id: partId }));
      expect(page.items.every((item: { card: { type: string } }) => item.card.type === 'part')).toBe(true);
      await app.inject('/api/v1/search?' + new URLSearchParams({ q: 'колодки Yamaha' }));
      expect(provider).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      await db.prisma.listing.delete({ where: { id: bike.id } });
    }
  });

  it('interprets an empty first page and reuses the filters on later pages', async () => {
    vi.stubEnv('AI_SEARCH_ENABLED', 'true');
    vi.stubEnv('OPENAI_API_KEY', 'local-test');
    const provider = vi.fn(async () =>
      Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: '{"tab":"parts","q":"Yamaha","keywordUse":"product"}' }],
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', provider);
    const search = (params: Record<string, string>) =>
      app.inject('/api/v1/search?' + new URLSearchParams(params));
    try {
      expect((await search({ q: 'Yamaha', view: 'catalog' })).json().total).toBeGreaterThan(0);
      expect(provider).not.toHaveBeenCalled();
      const q = 'Порадьте, будь ласка, '.repeat(12) + 'чи є якісь запчастини для ямахи?';
      const first = (await search({ q, limit: '1', view: 'cards' })).json();
      expect(first.items).toHaveLength(1);
      expect(first.nextCursor).toMatch(/^ai\./);
      const next = (
        await search({ q, limit: '1', view: 'cards', cursor: first.nextCursor })
      ).json();
      expect(next.items[0].id).not.toBe(first.items[0].id);
      for (const page of [first, next])
        expect(page.items[0].card).toMatchObject({
          id: page.items[0].id,
          type: 'part',
          price: expect.any(Number),
        });
      expect(provider).toHaveBeenCalledTimes(1);
      const redirect = (await search({ q, view: 'catalog' })).json();
      expect(new URLSearchParams(redirect.catalogQuery).get('tab')).toBe('parts');
      expect(provider).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it('keeps structured motorcycle constraints when the interpreter emits a wish as a keyword', async () => {
    vi.stubEnv('AI_SEARCH_ENABLED', 'true');
    vi.stubEnv('OPENAI_API_KEY', 'local-test');
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    const filters = { tab: 'motorcycle', brand: 'Yamaha', minYear: 1900 };
    try {
      for (const extra of [
        { q: 'быстрый' },
        { q: 'жвавий', qAlt: 'резвый', keywordUse: 'preference' },
        { preferences: ['приятный для дальних поездок'] },
        { q: 'real-feature-with-no-matches', keywordUse: 'required-feature' },
      ]) {
        provider.mockResolvedValueOnce(Response.json({
          status: 'completed',
          output: [{ type: 'message', content: [
            { type: 'output_text', text: JSON.stringify({ ...filters, ...extra }) },
          ] }],
        }));
        const page = (await app.inject('/api/v1/search?' + new URLSearchParams({
          q: 'интересует что-нибудь для неспешных воскресных поездок на ямахе', view: 'cards',
        }))).json();
        const applied = Object.fromEntries(new URLSearchParams(page.catalogQuery));
        expect(applied).toMatchObject({ brand: 'Yamaha', minYear: '1900' });
        if (extra.keywordUse === 'required-feature') {
          expect(applied.q).toBe(extra.q);
          expect(page.total).toBe(0);
        } else {
          expect(applied.q).toBeUndefined();
          expect(applied.qAlt).toBeUndefined();
          expect(page.total).toBeGreaterThan(0);
        }
      }
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it('handles blank or punctuation-only input, malformed cursors and hidden listings', async () => {
    for (const q of ['', '  ', "! | '%:_*"]) {
      const response = await app.inject('/api/v1/search?' + new URLSearchParams({ q }));
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ items: [], total: 0, nextCursor: null });
    }
    const invalid = await app.inject('/api/v1/search?q=Yamaha&cursor=oops');
    expect(invalid.statusCode).toBe(400);
    const hidden = await db.prisma.listing.findFirstOrThrow({ where: { status: 'archived' } });
    const results = await app.inject('/api/v1/search?' + new URLSearchParams({ q: hidden.title }));
    expect(results.json().items.map((r: { id: string }) => r.id)).not.toContain(hidden.id);
  });

  it('keeps pagination and visibility identical between global search and catalog', async () => {
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ q: 'Yamaha', limit: '2' });
      if (cursor) query.set('cursor', cursor);
      const [page, catalog] = await Promise.all([
        app.inject('/api/v1/search?' + query),
        app.inject('/api/v1/listings?' + query),
      ]);
      expect(page.statusCode).toBe(200);
      expect(catalog.statusCode).toBe(200);
      const result = page.json();
      const next = result.items.map((row: { id: string }) => row.id);
      expect(next).toEqual(catalog.json().items.map((row: { id: string }) => row.id));
      expect(result.nextCursor).toBe(catalog.json().nextCursor);
      for (const id of next) {
        expect(ids).not.toContain(id);
        ids.push(id);
      }
      cursor = result.nextCursor;
    } while (cursor);
    expect(ids.length).toBeGreaterThan(2);
    expect(ids).toEqual(expect.arrayContaining(['l2', 'l12', partId]));
  });
});
