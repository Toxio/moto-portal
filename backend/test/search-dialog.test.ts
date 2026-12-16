import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

vi.mock('../src/exchange-rates.js', () => ({ exchangeRates: async () => ({ UAH: 1, USD: 40, EUR: 50 }) }));

const route = '/api/v1/search-dialog';
type Answer = { text: string } | { action: string };

describe.skipIf(!process.env.TEST_DATABASE_URL)('guest listing search with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let hryvniaId: string;
  const dialogIds: string[] = [];

  beforeAll(async () => {
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
    // Same nominal price and brand as the euro fixture, in a different currency.
    const listing = await db.prisma.listing.create({
      data: {
        ownerId: 'demo-seller',
        type: 'motorcycle',
        title: 'Honda для перевірки валюти',
        description: 'Тест валют',
        model: 'Проверка валюты',
        brand: 'Honda',
        mileageKm: 5000,
        price: 4800,
        currency: 'UAH',
        condition: 'used',
        city: 'Київ',
        imageUrl: '/fixture.png',
      },
    });
    hryvniaId = listing.id;
  });

  afterAll(async () => {
    if (db) {
      await db.prisma.searchDialog.deleteMany({ where: { id: { in: dialogIds } } });
      if (hryvniaId) await db.prisma.listing.delete({ where: { id: hryvniaId } });
      await app?.close();
      await db.prisma.$disconnect();
    }
  });

  async function guest() {
    const reply = await app.inject(route);
    expect(reply.statusCode, reply.body).toBe(200);
    const [cookie] = reply.cookies;
    expect(cookie.httpOnly).toBe(true);
    dialogIds.push(createHash('sha256').update(cookie.value).digest('hex'));
    return cookie.name + '=' + cookie.value;
  }

  function answer(
    cookie: string,
    version: number,
    input: Answer,
    clientMessageId: string = randomUUID(),
  ) {
    return app.inject({
      method: 'POST',
      url: route + '/messages',
      headers: { cookie },
      payload: { version, clientMessageId, ...input },
    });
  }

  it('treats an unqualified upper bound as mileage, resumes it and isolates guest histories', async () => {
    const cookie = await guest();
    const reply = await answer(cookie, 0, { text: 'Honda до 5000' });
    expect(reply.statusCode, reply.body).toBe(200);
    const state = reply.json();
    expect(state.filters).toMatchObject({ brand: 'Honda', maxMileageKm: 5000 });
    expect(state.filters).not.toHaveProperty('maxPrice');
    expect(state.items).toContainEqual(expect.objectContaining({ id: hryvniaId, mileageKm: 5000 }));
    expect(state.items.map((item: { id: string }) => item.id)).not.toContain('demo-honda-eur');
    expect((await app.inject({ url: route, headers: { cookie } })).json()).toMatchObject({
      filters: state.filters,
      messages: state.messages,
      version: state.version,
    });
    const otherCookie = await guest();
    expect(
      (await app.inject({ url: route, headers: { cookie: otherCookie } })).json(),
    ).toMatchObject({ version: 0, messages: [] });
  });

  it('honours an explicitly monetary query in the specified currency', async () => {
    const cookie = await guest();
    const reply = await answer(cookie, 0, { text: 'Honda до 5000 EUR' });
    expect(reply.statusCode, reply.body).toBe(200);
    const state = reply.json();
    expect(state.filters).toMatchObject({ brand: 'Honda', maxPrice: 5000, currency: 'EUR' });
    expect(state.filters).not.toHaveProperty('maxMileageKm');
    expect(state.items).toContainEqual(expect.objectContaining({ id: 'demo-honda-eur' }));
    expect(state.items.map((item: { id: string }) => item.id)).toContain(hryvniaId);
  });

  it('starts without storing an empty dialog and opens a fresh one after expiry', async () => {
    const cookie = await guest();
    const id = dialogIds.at(-1)!;
    expect(await db.prisma.searchDialog.findUnique({ where: { id } })).toBeNull();
    expect((await answer(cookie, 0, { text: 'Honda' })).statusCode).toBe(200);
    await db.prisma.searchDialog.update({ where: { id }, data: { expiresAt: new Date(0) } });
    const fresh = await app.inject({ url: route, headers: { cookie } });
    expect(fresh.statusCode).toBe(200);
    expect(fresh.json()).toMatchObject({ version: 0, filters: {}, messages: [] });
    const [renewal] = fresh.cookies;
    expect(renewal.name + '=' + renewal.value).not.toBe(cookie);
  });

  it('replays one turn once, detects concurrent edits and can remove a filter after an empty search', async () => {
    const cookie = await guest();
    const turnId = randomUUID();
    const request = () => answer(cookie, 0, { text: 'Honda до 1 км' }, turnId);
    const first = await request();
    expect(first.statusCode, first.body).toBe(200);
    const result = first.json();
    expect(result.items).toHaveLength(0);
    const repeat = await request();
    expect(repeat.statusCode, repeat.body).toBe(200);
    expect(repeat.json()).toMatchObject({ version: result.version, messages: result.messages });
    expect((await answer(cookie, 0, { text: 'Yamaha' })).statusCode).toBe(409);
    const remove = result.suggestions.find(
      (s: { action: string }) => s.action === 'remove:maxMileageKm',
    );
    expect(remove).toBeDefined();
    const relaxed = await answer(cookie, result.version, { action: remove.action });
    expect(relaxed.statusCode, relaxed.body).toBe(200);
    expect(relaxed.json().filters).not.toHaveProperty('maxMileageKm');
    expect(relaxed.json().items).toContainEqual(expect.objectContaining({ id: 'demo-honda-eur' }));
  });
});
