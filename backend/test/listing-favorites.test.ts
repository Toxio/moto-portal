import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { connectDatabase } from '../src/database.js';
import { databaseUrl } from '../src/config.js';

describe.skipIf(!process.env.TEST_DATABASE_URL)('listing price notifications', () => {
  let db: ReturnType<typeof connectDatabase>, app: Awaited<ReturnType<typeof buildApp>>;
  const users: string[] = [],
    listings: string[] = [];
  beforeAll(async () => {
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
  });
  afterAll(async () => {
    await db.prisma.listing.deleteMany({ where: { id: { in: listings } } });
    await db.prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
    await db.prisma.$disconnect();
  });
  async function actor() {
    const token = randomBytes(32).toString('hex');
    const who = await db.prisma.user.create({
      data: {
        nickname: 'Watch',
        sessions: {
          create: {
            id: createHash('sha256').update(token).digest('hex'),
            provider: 'google',
            expiresAt: new Date(Date.now() + 600000),
          },
        },
      },
    });
    users.push(who.id);
    const cookie = 'la_moto_account=' + token;
    const me = await app.inject({ url: '/api/v1/me', headers: { cookie } });
    return { id: who.id, headers: { cookie, 'x-csrf-token': me.json().csrfToken as string } };
  }
  it('records only comparable price drops for current watchers and acknowledges the exact event', async () => {
    const [buyer, owner] = await Promise.all([actor(), actor()]);
    const { id } = await db.prisma.listing.create({
      data: {
        type: 'motorcycle',
        ownerId: owner.id,
        title: 'Watch test',
        description: 'Test',
        price: 5000,
        currency: 'USD',
        condition: 'used',
        city: 'Київ',
        imageUrl: '/bike.jpg',
      },
    });
    listings.push(id);
    const base = '/api/v1/me/listing-favorites',
      url = base + '/' + id;
    const save = (who: typeof buyer) => app.inject({ method: 'PUT', url, headers: who.headers });
    const alerts = async (who = buyer) =>
      (await app.inject({ url: base + '/items?alerts=true', headers: who.headers })).json().items;
    expect((await app.inject({ method: 'PUT', url })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'PUT', url, headers: { cookie: buyer.headers.cookie } }))
        .statusCode,
    ).toBe(403);
    await db.prisma.listing.update({ where: { id }, data: { price: 4800 } });
    for (const result of await Promise.all([save(buyer), save(buyer), save(owner)]))
      expect(result.statusCode).toBe(200);
    expect(await alerts()).toEqual([]);
    await db.prisma.listing.update({ where: { id }, data: { price: 4500, currency: 'EUR' } });
    await db.prisma.listing.update({ where: { id }, data: { price: 4600 } });
    expect(await alerts()).toEqual([]);
    await db.prisma.listing.update({ where: { id }, data: { price: 4200 } });
    expect(await alerts()).toMatchObject([
      { id, notice: { version: 1, from: 4600, to: 4200, currency: 'EUR' } },
    ]);
    expect(await alerts(owner)).toEqual([]);
    await db.prisma.listing.update({ where: { id }, data: { price: 4000 } });
    const read = (version: number) =>
      app.inject({
        method: 'POST',
        url: url + '/read',
        headers: buyer.headers,
        payload: { version },
      });
    await read(1);
    expect(await alerts()).toMatchObject([{ notice: { version: 2, from: 4200, to: 4000 } }]);
    await read(2);
    expect(await alerts()).toEqual([]);
    await db.prisma.listing.update({ where: { id }, data: { price: 0, dealMode: 'exchange' } });
    expect(await alerts()).toEqual([]);
    await db.prisma.listing.update({ where: { id }, data: { status: 'archived' } });
    expect((await save(buyer)).statusCode).toBe(404);
    const page = (await app.inject({ url: base + '/items', headers: buyer.headers })).json();
    expect(page.items).toMatchObject([{ id, available: false, title: '', notice: null }]);
    expect((await app.inject({ method: 'DELETE', url, headers: buyer.headers })).statusCode).toBe(
      200,
    );
    await db.prisma.listing.update({
      where: { id },
      data: { status: 'published', dealMode: 'sale', price: 3500 },
    });
    await db.prisma.listing.update({ where: { id }, data: { price: 3100 } });
    expect((await app.inject({ url: base, headers: buyer.headers })).json().items).toEqual([]);
  });
});
