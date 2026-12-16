import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

vi.mock('../src/exchange-rates.js', () => ({ exchangeRates: async () => ({ UAH: 1, USD: 40, EUR: 50 }) }));

// Uses the development fixtures loaded into a dedicated test DB by CI.
describe.skipIf(!process.env.TEST_DATABASE_URL)('public catalog with PostgreSQL', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let database: ReturnType<typeof connectDatabase>;

  beforeAll(async () => {
    database = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    app = await buildApp({ prisma: database.prisma, checkDatabase: database.check, logger: false });
  });

  afterAll(async () => {
    await app?.close();
    await database?.prisma.$disconnect();
  });

  it('finds the Latin listing through Ukrainian and Russian names', async () => {
    for (const filters of [
      { q: 'Хонда Африка Твін' },
      { q: 'Honda Африка Твин' },
      { brand: 'Хонда', model: 'Африка Твин' },
    ]) {
      const query = new URLSearchParams(Object.entries(filters));
      const response = await app.inject('/api/v1/listings?' + query);
      expect(response.statusCode).toBe(200);
      expect(response.json().items).toContainEqual(expect.objectContaining({ id: 'l3' }));
    }
  });

  it('finds model families and indices inside longer manufacturer designations', async () => {
    for (const [model, id] of [['Р1', 'l2'], ['Фет Бой', 'l1'], ['Африка Твін', 'l3']] as const) {
      const response = await app.inject('/api/v1/listings?' + new URLSearchParams({ model }));
      expect(response.statusCode).toBe(200);
      expect(response.json().items).toContainEqual(expect.objectContaining({ id }));
    }
  });

  it('resolves the front wheel from the parts dictionary to its public detail URL', async () => {
    const parts = await app.inject('/api/v1/parts');
    expect(parts.json().items).toContainEqual(expect.objectContaining({ id: 'front-wheel' }));
    const result = await app.inject('/api/v1/listings?type=part&partId=front-wheel');
    expect(result.statusCode).toBe(200);
    const { items } = result.json();
    expect(items).toContainEqual(expect.objectContaining({ id: 'l12' }));
    for (const item of items) {
      expect(item.partId).toBe('front-wheel');
      const detail = await app.inject('/api/v1/listings/' + encodeURIComponent(item.id));
      expect(detail.statusCode).toBe(200);
      expect(detail.json()).toEqual({ ...item, ...(!item.sourceLabel && { sellerId: expect.any(String) }) });
    }
  });

  it('offers the imported seller’s messenger only when a contact is available', async () => {
    await database.prisma.listingSourceLabel.upsert({
      where: { id: 'telegram' },
      create: { id: 'telegram', name: 'Telegram' },
      update: {},
    });
    const listing = await database.prisma.listing.create({
      data: {
        type: 'motorcycle',
        title: 'Test import',
        description: 'Test contact',
        price: 100,
        currency: 'USD',
        city: 'Київ',
        condition: 'used',
        imageUrl: '/bike.jpg',
        source: 'viber',
        phone: '0670000001',
      },
    });
    const detail = async () => (await app.inject('/api/v1/listings/' + listing.id)).json();
    const update = (fields: { externalId?: string; phone?: string | null; source?: string; description?: string }) =>
      database.prisma.listing.update({ where: { id: listing.id }, data: fields });
    try {
      expect(await detail()).not.toHaveProperty('viberChatUrl');
      await update({ externalId: listing.id });
      expect((await detail()).viberChatUrl).toBe('viber://chat?number=%2B380670000001');
      await update({ phone: '+48 500-000-001' });
      expect((await detail()).viberChatUrl).toBe('viber://chat?number=%2B48500000001');
      await update({ phone: null });
      expect(await detail()).not.toHaveProperty('viberChatUrl');
      await update({ source: 'telegram', phone: '0670000001' });
      expect((await detail()).telegramChatUrl).toBe('https://t.me/+380670000001');
      expect(await detail()).not.toHaveProperty('viberChatUrl');
      await update({ description: '📱 ТГ - @example_rider', phone: null });
      expect((await detail()).telegramChatUrl).toBe('https://t.me/example_rider');
      await update({ description: 'Публікація: https://t.me/moto_bazar_ua/123' });
      expect(await detail()).not.toHaveProperty('telegramChatUrl');
      await update({ source: 'olx', phone: '+380670000001' });
      expect(await detail()).not.toHaveProperty('telegramChatUrl');
      expect(await detail()).not.toHaveProperty('viberChatUrl');
    } finally {
      await database.prisma.listing.delete({ where: { id: listing.id } });
    }
  });

  it('filters parts by deal, origin and negotiability with the matching total', async () => {
    const part = await database.prisma.listing.create({
      data: {
        type: 'part',
        ownerId: 'demo-seller',
        title: 'Тест фильтров',
        description: 'Тест',
        price: 50,
        currency: 'USD',
        condition: 'used',
        city: 'Киев',
        brand: 'Parts filter fixture',
        partId: 'front-wheel',
        dealMode: 'sale',
        partKind: 'original',
        negotiable: true,
        imageUrl: '/test.webp',
      },
    });
    try {
      const base = '/api/v1/listings?type=part&partId=front-wheel&brand=Parts%20filter%20fixture';
      for (const [filters, expected] of [
        ['dealMode=sale&partKind=original&negotiable=true&currency=USD&maxPrice=50', 1],
        ['partKind=aftermarket', 0],
        ['negotiable=false', 0],
        ['dealMode=exchange', 0],
        ['dealMode=free', 0],
      ] as const) {
        const res = await app.inject(base + '&' + filters);
        expect(res.statusCode).toBe(200);
        expect(res.json().total).toBe(expected);
        expect(res.json().items.map((item: { id: string }) => item.id)).toEqual(
          expected ? [part.id] : [],
        );
      }
      const facets = async (type: string) =>
        (await app.inject('/api/v1/listings/facets?type=' + type)).json().brands;
      expect(await facets('part')).toContain(part.brand);
      expect(await facets('motorcycle')).not.toContain(part.brand);
    } finally {
      await database.prisma.listing.delete({ where: { id: part.id } });
    }
  });

  it('matches inclusive price bounds across currencies without changing seller prices', async () => {
    expect((await app.inject('/api/v1/listings?maxPrice=5000')).statusCode).toBe(400);
    const brand = 'Currency boundary fixture';
    const common = { brand, ownerId: 'demo-seller', type: 'motorcycle', title: brand, description: brand, city: 'Київ',
      condition: 'used', imageUrl: '/test.png', status: 'published', year: 2020 } as const;
    await database.prisma.listing.createMany({data: [
      { ...common, price: 4000, currency: 'UAH' }, { ...common, price: 100, currency: 'USD' },
      { ...common, price: 80, currency: 'EUR' }, { ...common, price: 100.01, currency: 'USD' },
      { ...common, price: 3999.99, currency: 'UAH' }, { ...common, price: 100, currency: 'USD', year: 2019 },
    ]});
    try {
      for (const [currency, bound] of [['USD', '100'], ['UAH', '4000']]) {
        const query = new URLSearchParams({brand, currency, minPrice: bound, maxPrice: bound, minYear:'2020', maxYear:'2020'});
        const response = await app.inject('/api/v1/listings?' + query);
        expect(response.statusCode).toBe(200);
        expect(response.json().total).toBe(3);
        expect(response.json().items.map((item: {price:number;currency:string}) => [item.currency,item.price]))
          .toEqual(expect.arrayContaining([['UAH',4000],['USD',100],['EUR',80]]));
      }
    } finally { await database.prisma.listing.deleteMany({where:{brand}}); }
  });

  it('applies inclusive year bounds and supports exact-year catalog links', async () => {
    for (const [filters, first, last] of [
      ['minYear=2019&maxYear=2020', 2019, 2020],
      ['minYear=2020', 2020, 9999],
      ['maxYear=2019', 1800, 2019],
      ['minYear=2020&maxYear=2020', 2020, 2020],
      ['year=2020', 2020, 2020],
    ] as const) {
      const expected = await database.prisma.listing.findMany({
        where: { status: 'published', type: 'motorcycle', year: { gte: first, lte: last } },
        select: { id: true },
      });
      const response = await app.inject('/api/v1/listings?type=motorcycle&limit=100&' + filters);
      expect(response.statusCode).toBe(200);
      const { items, total } = response.json();
      expect(total).toBe(expected.length);
      expect(items.map((item: { id: string }) => item.id).sort()).toEqual(
        expected.map((item) => item.id).sort(),
      );
    }
    for (const filters of ['minYear=2021&maxYear=2020', 'minYear=1799', 'maxYear=2020.5']) {
      expect((await app.inject('/api/v1/listings?' + filters)).statusCode).toBe(400);
    }
  });

  it('filters motorcycles by an inclusive maximum and leaves unknown mileage unset', async () => {
    const matches = await app.inject('/api/v1/listings?maxMileageKm=12000');
    expect(matches.statusCode).toBe(200);
    expect(matches.json().items).toContainEqual(
      expect.objectContaining({ id: 'l2', type: 'motorcycle', mileageKm: 12000 }),
    );
    for (const listing of matches.json().items) {
      expect(listing.type).toBe('motorcycle');
      expect(listing.mileageKm).toBeLessThanOrEqual(12000);
    }
    expect((await app.inject('/api/v1/listings/l1')).json()).not.toHaveProperty('mileageKm');
    expect((await app.inject('/api/v1/listings/l12')).json()).not.toHaveProperty('mileageKm');
    const below = await app.inject('/api/v1/listings?maxMileageKm=11999');
    const ids = below.json().items.map((listing: { id: string }) => listing.id);
    expect(ids).not.toContain('l1');
    expect(ids).not.toContain('l2');
    expect(
      (await app.inject('/api/v1/listings?type=gear&maxMileageKm=9999999')).json().items,
    ).toEqual([]);
    for (const invalid of [-1, 0.5, 10000000]) {
      expect((await app.inject('/api/v1/listings?maxMileageKm=' + invalid)).statusCode).toBe(400);
    }
  });

  it('paginates all public listings without dropping or repeating equal-date records', async () => {
    const published = await database.prisma.listing.count({ where: { status: 'published' } });
    const seen = new Set<string>();
    let cursor: string | null = null;
    do {
      const params = new URLSearchParams({ limit: '2' });
      if (cursor) params.set('cursor', cursor);
      const response = await app.inject('/api/v1/listings?' + params);
      expect(response.statusCode).toBe(200);
      const page = response.json();
      expect(page.total).toBe(published);
      expect(page.items.length).toBeGreaterThan(0);
      expect(page.items.length).toBeLessThanOrEqual(2);
      for (const { id } of page.items) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
      cursor = page.nextCursor;
    } while (cursor);

    const ranked = await database.prisma.listing.findMany({
      where: { status: 'published' },
      orderBy: [{ isPremium: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    expect([...seen]).toEqual(ranked.map(({ id }) => id));
    expect(seen.size).toBe(published);
    const hidden = await database.prisma.listing.findFirstOrThrow({
      where: { status: 'archived' },
    });
    expect(seen.has(hidden.id)).toBe(false);
    expect((await app.inject('/api/v1/listings/' + hidden.id)).statusCode).toBe(404);
    expect((await app.inject('/api/v1/listings/nonexistent-test-id')).statusCode).toBe(404);
  });

  it('continues an already open chronological feed across the premium-order rollout', async () => {
    const rows = await database.prisma.listing.findMany({
      where: { status: 'published' },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 3,
    });
    const legacy = (row: typeof rows[number]) =>
      Buffer.from(JSON.stringify([row.publishedAt.toISOString(), row.id])).toString('base64url');
    const page = await app.inject('/api/v1/listings?limit=1&cursor=' + legacy(rows[0]));
    expect(page.statusCode).toBe(200);
    expect(page.json().items.map((item: { id: string }) => item.id)).toEqual([rows[1].id]);
    expect(page.json().nextCursor).toBe(legacy(rows[1]));
  });

  it('returns brands independently of page size and filters premium listings', async () => {
    const facets = await app.inject('/api/v1/listings/facets');
    expect(facets.json().brands).toEqual(
      expect.arrayContaining(['Honda', 'Harley-Davidson', 'BMW']),
    );
    const response = await app.inject(
      '/api/v1/listings?type=motorcycle&brand=honda&isPremium=true',
    );
    expect(response.json().items).toContainEqual(
      expect.objectContaining({ id: 'l3', isPremium: true }),
    );
    for (const item of response.json().items) {
      expect(item.brand).toBe('Honda');
      expect(item.isPremium).toBe(true);
    }
    expect((await app.inject('/api/v1/listings?brand=Unknown-Test-Brand')).json()).toEqual({
      items: [],
      total: 0,
      nextCursor: null,
    });
  });
});
