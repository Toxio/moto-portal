import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, InjectOptions } from 'fastify';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl, readConfig } from '../src/config.js';
import { connectDatabase } from '../src/database.js';
import { cleanupMedia } from '../src/media-cleanup.js';
import { diskMediaStorage } from '../src/media-storage.js';
import { reserveStorage, storedMediaBytes } from '../src/media-budget.js';

const purge = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@vercel/functions', () => ({ dangerouslyDeleteByTag: purge }));

const collection = '/api/v1/listing-drafts';
const fields = {
  type: 'motorcycle',
  title: 'Тест публикации Yamaha',
  description: 'Проверка публикации объявления через диалог',
  condition: 'used',
  city: 'Одесса',
  price: 3249.95,
  currency: 'EUR',
  brand: 'Yamaha',
  model: 'MT-03',
  year: 2019,
  motorcycle: { deal: 'Обмен', safety: ['ABS'], engine: 321 },
} as const;

it('enables local test login only for an explicit local development or test server', () => {
  const env = { DATABASE_URL: 'postgresql://localhost/test', DEV_DRAFT_OWNER: 'dev-a' };
  for (const extra of [
    { NODE_ENV: 'production' },
    { NODE_ENV: 'development', HOST: '0.0.0.0' },
    { NODE_ENV: 'test', DEV_DRAFT_OWNER: 'other' },
  ]) {
    expect(() => readConfig({ ...env, ...extra })).toThrow();
  }
  expect(readConfig({ ...env, NODE_ENV: 'development' }).draftOwner).toBe('dev-a');
});

async function asPerson(app: FastifyInstance, persona: 'dev-a' | 'dev-b') {
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/dev',
    headers: { host: 'localhost', origin: 'http://localhost' },
    payload: { persona },
  });
  expect(login.statusCode, login.body).toBe(200);
  const cookie = login.cookies.map(({ name, value }) => name + '=' + value).join('; ');
  const csrf = login.json().csrfToken as string;
  return {
    inject(input: string | InjectOptions) {
      const options = typeof input === 'string' ? { url: input } : input;
      return app.inject({
        ...options,
        headers: { cookie, 'x-csrf-token': csrf, ...options.headers },
      });
    },
    async logout() {
      return app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { cookie, 'x-csrf-token': csrf },
      });
    },
  };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)('listing draft workflow with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>;
  type Actor = Awaited<ReturnType<typeof asPerson>>;
  let seller: Actor;
  let other: Actor;
  let reader: FastifyInstance;
  let directory: string;
  let draftId: string | undefined;
  let listingId: string | undefined;
  let sourceId: string | undefined;
  let photo: Buffer;

  beforeAll(async () => {
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    const active = await db.prisma.listingDraft.count({
      where: { ownerId: 'dev-a', status: 'active' },
    });
    if (active) throw new Error('Use a dedicated TEST_DATABASE_URL with no active dev-a draft');
    directory = await mkdtemp(join(tmpdir(), 'la-moto-test-media-'));
    const options = {
      prisma: db.prisma,
      checkDatabase: db.check,
      logger: false,
      storage: diskMediaStorage(directory),
    };
    reader = await buildApp({ ...options, draftOwner: 'dev-a' });
    seller = await asPerson(reader, 'dev-a');
    other = await asPerson(reader, 'dev-b');
    photo = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#ab2233' } })
      .png()
      .toBuffer();
  });

  afterEach(async () => {
    if (draftId) await db.prisma.listingDraft.deleteMany({ where: { id: draftId } });
    if (listingId) await db.prisma.listing.deleteMany({ where: { id: listingId } });
    if (sourceId) await db.prisma.listingSourceLabel.deleteMany({ where: { id: sourceId } });
    sourceId = undefined;
    draftId = undefined;
    listingId = undefined;
  });

  afterAll(async () => {
    await Promise.all([seller?.logout(), other?.logout()]);
    await reader?.close();
    await db?.prisma.$disconnect();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  async function start() {
    const reply = await seller.inject({ method: 'POST', url: collection, payload: {} });
    expect(reply.statusCode, reply.body).toBeLessThan(300);
    const draft = reply.json();
    draftId = draft.id;
    return { url: collection + '/' + draft.id, draft };
  }

  async function reserve(url: string, version: number) {
    const result = await seller.inject({
      method: 'POST',
      url: url + '/media',
      payload: { version },
    });
    expect(result.statusCode, result.body).toBeLessThan(300);
    return result.json() as { mediaId: string; uploadUrl: string };
  }

  async function upload(app: Actor, url: string, bytes: Buffer) {
    return app.inject({
      method: 'PUT',
      url,
      headers: { 'content-type': 'image/png' },
      payload: bytes,
    });
  }

  it('resumes only the selected type, including concurrent opens and legacy drafts', async () => {
    const { draft: legacy } = await start();
    const open = async (type: 'part' | 'motorcycle' | 'gear') => {
      const result = await seller.inject({ method: 'POST', url: collection + '?type=' + type, payload: {} });
      expect(result.statusCode, result.body).toBe(200);
      expect(result.json().fields.type).toBe(type);
      return result.json();
    };
    const part = await open('part');
    expect(part.id).toBe(legacy.id);
    const saved = await seller.inject({ method: 'POST', url: collection + '/' + part.id + '/messages',
      payload: { clientMessageId: randomUUID(), version: part.version, fields: { title: 'Глушитель' } },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const created = new Set<string>();
    try {
      const [bike, sameBike, gear] = await Promise.all((['motorcycle', 'motorcycle', 'gear'] as const).map(
        async type => {
          const draft = await open(type);
          created.add(draft.id);
          return draft;
        },
      ));
      expect(bike.id).toBe(sameBike.id);
      expect(new Set([part.id, bike.id, gear.id]).size).toBe(3);
      expect(bike.fields.title).toBeUndefined();
      expect((await open('part')).fields.title).toBe('Глушитель');
      const collision = await seller.inject({ method: 'POST', url: collection + '/' + part.id + '/messages',
        payload: { clientMessageId: randomUUID(), version: saved.json().version, fields: { type: 'motorcycle' } },
      });
      expect(collision.statusCode).toBe(409);
      expect(collision.json().code).toBe('DRAFT_TYPE_EXISTS');
    } finally {
      await db.prisma.listingDraft.deleteMany({ where: { ownerId: 'dev-a', id: { in: [...created] } } });
    }
  });

  it('flags words in manual submissions and checks previously saved text at publication', async () => {
    const { url, draft } = await start();
    const send = (patch: Record<string, string>, version = draft.version) =>
      seller.inject({ method: 'POST', url: url + '/messages', payload: {
        clientMessageId: randomUUID(), version, fields: patch,
      } });
    for (const [path, word] of [
      ['title', 'Х.У.Й'], ['description', 'піздець'], ['title', 'eбать'], ['description', 'йобаний'],
      ['title', 'F.U.C.K'], ['description', 'bullsh1t'], ['description', 'motherfuckers'],
      ['title', 'asshole'], ['description', 'bitching'],
    ]) {
      const result = await send({ [path]: 'Honda ' + word });
      expect(result.statusCode).toBe(400);
      expect(result.json()).toMatchObject({ code: 'LISTING_PROFANITY', fields: [{ path, message: word }] });
    }
    const clean = await send({ title: 'Honda Monkey Classic', description: 'Страхуй мотоцикл. Євробляха, колір синій. Chassis assembly, cockpit, Scunthorpe.' });
    expect(clean.statusCode, clean.body).toBe(200);
    await db.prisma.listingDraft.update({ where: { id: draft.id }, data: { fields: { ...fields, description: 'Fucking bike' } } });
    const blocked = await seller.inject({ method: 'POST', url: url + '/publish', payload: { version: clean.json().version } });
    expect(blocked.statusCode).toBe(400);
    expect((await seller.inject(url)).json().status).toBe('active');
  });

  it('copies profile contact defaults once and lets the owner change or remove them per listing', async () => {
    const me = '/api/v1/me';
    const original = (await seller.inject(me)).json().user;
    const setName = (contactName: string | null) =>
      seller.inject({ method: 'PATCH', url: me, payload: { contactName } });
    const profilePhone = (phone: string | null) =>
      seller.inject({ method: 'PATCH', url: me, payload: { phone } });
    try {
      expect((await setName('x'.repeat(101))).statusCode).toBe(400);
      expect((await setName('  Олена  ')).json().user.contactName).toBe('Олена');
      expect((await seller.inject(me)).json().user.contactName).toBe('Олена');
      expect((await profilePhone('invalid')).statusCode).toBe(400);
      expect((await profilePhone('+380 (67) 000-00-01')).json().user.phone).toBe('+380670000001');
      const preferences = (allowTelegram: boolean, allowViber: boolean) =>
        seller.inject({ method: 'PATCH', url: me, payload: { allowTelegram, allowViber } });
      expect((await preferences(true, true)).json().user).toMatchObject({ allowTelegram: true, allowViber: true });
      const { draft, url } = await start();
      expect(draft.fields.phone).toBe('+380670000001');
      expect(draft.fields.contactName).toBe('Олена');
      await preferences(false, false);
      expect((await start()).draft.fields).toMatchObject({ allowTelegram: true, allowViber: true });
      expect(draft.fields).not.toHaveProperty('publicEmail');
      expect((await setName(null)).json().user.contactName).toBeNull();
      expect((await start()).draft.fields.contactName).toBe('Олена');
      expect((await profilePhone(null)).json().user.phone).toBeNull();
      expect((await start()).draft.fields.phone).toBe('+380670000001');

      const answer = await seller.inject({
        method: 'POST',
        url: url + '/messages',
        payload: {
          version: draft.version,
          clientMessageId: randomUUID(),
          fields: {
            type: 'gear',
            title: 'Телефон объявления',
            description: 'Проверка контактов',
            price: 10,
            currency: 'UAH',
            condition: 'used',
            city: 'Київ',
            phone: '+48 500 000 001',
            allowViber: false,
            contactName: 'Алекс',
            publicEmail: 'seller@example.org',
          },
        },
      });
      expect(answer.json().fields.phone).toBe('+48500000001');
      const reservation = await reserve(url, answer.json().version);
      const ready = await upload(seller, reservation.uploadUrl, photo);
      expect(ready.statusCode, ready.body).toBe(200);
      const pub = await seller.inject({
        method: 'POST',
        url: url + '/publish',
        payload: { version: ready.json().version },
      });
      expect(pub.statusCode, pub.body).toBe(200);
      listingId = pub.json().listingId;
      const path = '/api/v1/listings/' + listingId;
      expect((await reader.inject(path)).json()).toMatchObject({
        phone: '+48500000001',
        contactName: 'Алекс',
        publicEmail: 'seller@example.org',
      });
      const publicDetail = async () => (await reader.inject(path)).json();
      expect((await publicDetail()).telegramChatUrl).toBe('https://t.me/+48500000001');
      expect(await publicDetail()).not.toHaveProperty('viberChatUrl');
      let version = 0;
      for (const [allowTelegram, allowViber] of [[true, true], [false, true], [false, false]]) {
        const saved = await seller.inject({
          method: 'PATCH', url: '/api/v1/me/listings/' + listingId,
          payload: { version, fields: { allowTelegram, allowViber } },
        });
        expect(saved.statusCode, saved.body).toBe(200);
        expect(saved.json()).toMatchObject({ allowTelegram, allowViber });
        version = saved.json().version;
        const detail = await publicDetail();
        expect(detail.telegramChatUrl).toBe(allowTelegram ? 'https://t.me/+48500000001' : undefined);
        expect(detail.viberChatUrl).toBe(allowViber ? 'viber://chat?number=%2B48500000001' : undefined);
      }
      const clear = await seller.inject({
        method: 'PATCH',
        url: '/api/v1/me/listings/' + listingId,
        payload: { version, fields: { phone: null, contactName: null, publicEmail: null } },
      });
      expect(clear.statusCode, clear.body).toBe(200);
      const updated = (await reader.inject(path)).json();
      for (const key of ['phone', 'contactName', 'publicEmail'])
        expect(updated).not.toHaveProperty(key);
    } finally {
      await seller.inject({ method: 'PATCH', url: me,
        payload: { allowTelegram: original.allowTelegram, allowViber: original.allowViber } });
      await profilePhone(original.phone);
      await setName(original.contactName);
    }
  });

  it('reserves space for concurrent uploads and counts a retried upload only once', async () => {
    const { url, draft } = await start();
    const first = await reserve(url, draft.version);
    const fresh = (await seller.inject(url)).json();
    const second = await reserve(url, fresh.version);
    const ids = [first.mediaId, second.mediaId];
    const used = await storedMediaBytes(db.prisma);
    const budget = Number(used) + 450;
    const results = await Promise.allSettled(
      ids.map((id) => reserveStorage(db.prisma, id, 400, budget)),
    );
    expect(results.filter((result) => result.status === 'rejected')).toMatchObject([
      { reason: { code: 'MEDIA_STORAGE_FULL', statusCode: 507 } },
    ]);
    const claimed = ids[results.findIndex((result) => result.status === 'fulfilled')];
    await reserveStorage(db.prisma, claimed, 380, budget);
    expect(await storedMediaBytes(db.prisma)).toBe(used + 400n);
  });

  it('resumes one draft, deduplicates replies and rejects stale edits and foreign requests', async () => {
    const { url, draft } = await start();
    const second = await seller.inject({ method: 'POST', url: collection, payload: {} });
    expect(second.json().id).toBe(draft.id);
    expect((await other.inject(url)).statusCode).toBe(404);
    expect((await reader.inject({ method: 'POST', url: collection, payload: {} })).statusCode).toBe(
      401,
    );
    expect(
      (
        await seller.inject({
          method: 'POST',
          url: collection,
          headers: { 'x-csrf-token': '' },
          payload: {},
        })
      ).statusCode,
    ).toBeGreaterThanOrEqual(400);
    const payload = {
      version: draft.version,
      clientMessageId: randomUUID(),
      fields: { type: 'gear', title: 'Мотошлем HJC' },
    };
    const send = () => seller.inject({ method: 'POST', url: url + '/messages', payload });
    const [first, replay] = await Promise.all([send(), send()]);
    for (const reply of [first, replay]) {
      expect(reply.statusCode, reply.body).toBeLessThan(300);
      expect(reply.json().messages).toHaveLength(1);
    }
    const saved = (await seller.inject(url)).json();
    expect(saved.fields.title).toBe('Мотошлем HJC');
    expect(saved.version).toBe(draft.version + 1);
    const stale = await seller.inject({
      method: 'POST',
      url: url + '/messages',
      payload: { ...payload, clientMessageId: randomUUID() },
    });
    expect(stale.statusCode).toBe(409);
    const badPrice = await seller.inject({
      method: 'POST',
      url: url + '/messages',
      payload: { version: saved.version, clientMessageId: randomUUID(), fields: { price: -1 } },
    });
    expect(badPrice.statusCode).toBeGreaterThanOrEqual(400);
    expect((await seller.inject(url)).json().version).toBe(saved.version);
    expect(
      (await other.inject({ method: 'DELETE', url, payload: { version: saved.version } }))
        .statusCode,
    ).toBe(404);
    expect(
      (await seller.inject({ method: 'DELETE', url, payload: { version: saved.version } }))
        .statusCode,
    ).toBeLessThan(300);
    expect(
      (
        await seller.inject({
          method: 'POST',
          url: url + '/publish',
          payload: { version: saved.version },
        })
      ).statusCode,
    ).toBeGreaterThanOrEqual(400);
  });

  it('paginates only the current seller’s listings when publication dates match', async () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
    try {
      await db.prisma.listing.createMany({
        data: ids.map((id, i) => ({
          id,
          ownerId: i === 1 ? 'dev-b' : 'dev-a',
          type: 'gear' as const,
          title: 'Тест порядка объявлений',
          description: 'Шлем',
          city: 'Київ',
          condition: 'used' as const,
          price: 100,
          currency: 'UAH' as const,
          imageUrl: '/fixture.png',
          publishedAt: new Date('9999-01-01T00:00:00Z'),
        })),
      });
      const page = '/api/v1/me/listings?limit=1';
      const first = (await seller.inject(page)).json();
      expect(first.items.map((item: { id: string }) => item.id)).toEqual([ids[2]]);
      expect(first.nextCursor).toBeTruthy();
      const next = (
        await seller.inject(page + '&cursor=' + encodeURIComponent(first.nextCursor))
      ).json();
      expect(next.items.map((item: { id: string }) => item.id)).toEqual([ids[0]]);
    } finally {
      await db.prisma.listing.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it('revokes cancelled photos immediately and cleans up their stored files', async () => {
    const { url, draft } = await start();
    const intent = await reserve(url, draft.version);
    const ready = await upload(seller, intent.uploadUrl, photo);
    expect(ready.statusCode, ready.body).toBe(200);
    const { version, media } = ready.json();
    const storage = diskMediaStorage(directory);
    expect((await storage.get(intent.mediaId, 'main')).length).toBeGreaterThan(0);
    expect((await seller.inject({ method: 'DELETE', url, payload: { version } })).statusCode).toBe(
      200,
    );
    expect((await seller.inject(media[0].imageUrl)).statusCode).toBe(404);
    await cleanupMedia(db.prisma, storage);
    expect(await db.prisma.media.findUnique({ where: { id: intent.mediaId } })).toBeNull();
    for (const size of ['main', 'thumbnail'] as const) {
      await expect(storage.get(intent.mediaId, size)).rejects.toMatchObject({ code: 'ENOENT' });
    }
  });

  it('supports editing and clearing optional mileage without turning an empty reading into zero', async () => {
    const { url, draft } = await start();
    let version = draft.version;
    const save = (fields: object) =>
      seller.inject({
        method: 'POST',
        url: url + '/messages',
        payload: { version, clientMessageId: randomUUID(), fields },
      });
    const first = await save({ type: 'motorcycle', mileageKm: 0 });
    expect(first.statusCode).toBe(200);
    expect(first.json().fields.mileageKm).toBe(0);
    version = first.json().version;
    for (const invalid of [false, -1, 12.5, 10000000]) {
      expect((await save({ mileageKm: invalid })).statusCode).toBe(400);
    }
    const cleared = await save({ mileageKm: null });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().fields).not.toHaveProperty('mileageKm');
    version = cleared.json().version;
    const corrected = await save({ mileageKm: 23000 });
    expect(corrected.statusCode).toBe(200);
    version = corrected.json().version;
    const changedType = await save({ type: 'gear' });
    expect(changedType.statusCode).toBe(200);
    expect(changedType.json().fields).not.toHaveProperty('mileageKm');
  });

  it('serves the brand dictionary and matching plain and illustrated types', async () => {
    const brands = (await reader.inject('/api/v1/motorcycle-brands')).json().items;
    expect(brands).toContain('Honda');
    const plain = (await reader.inject('/api/v1/motorcycle-types')).json().items;
    const illustrated = (await reader.inject('/api/v1/motorcycle-types/with-images')).json().items;
    expect(plain.length).toBeGreaterThan(0);
    expect(
      illustrated.map(({ id, label }: { id: string; label: string }) => ({ id, label })),
    ).toEqual(plain);
    expect(illustrated.every((type: { imageUrl: string }) => Boolean(type.imageUrl))).toBe(true);
  });

  it('serves the eight home category images from the database', async () => {
    const types = (await reader.inject('/api/v1/motorcycle-types/with-images')).json().items;
    const bikes = ['sport', 'cruiser', 'chopper', 'enduro', 'touring', 'retro'];
    for (const id of [...bikes, 'gear', 'parts']) {
      const url = '/api/v1/category-photos/' + id;
      if (bikes.includes(id)) {
        expect(types).toContainEqual(expect.objectContaining({ id, imageUrl: url }));
      }
      const photo = await reader.inject(url);
      expect(photo.statusCode).toBe(200);
      expect(photo.headers['content-type']).toBe('image/webp');
      expect(photo.rawPayload.toString('ascii', 0, 4)).toBe('RIFF');
      expect(photo.rawPayload.toString('ascii', 8, 12)).toBe('WEBP');
    }
    expect((await reader.inject('/api/v1/category-photos/missing')).statusCode).toBe(404);
  });

  it('publishes gear details, matches any selected size and clears optional fields on edit', async () => {
    const { url, draft } = await start();
    const details = {
      brand: 'Test Gear',
      gearSeason: 'winter',
      gearMaterial: 'textile-leather',
      gearSizes: ['M', 'XXXL'],
    };
    const saved = await seller.inject({
      method: 'POST',
      url: url + '/messages',
      payload: {
        version: draft.version,
        clientMessageId: randomUUID(),
        fields: {
          type: 'gear',
          title: 'Куртка',
          description: 'Куртка с защитой',
          condition: 'new',
          price: 100,
          currency: 'EUR',
          city: 'Киев',
          ...details,
        },
      },
    });
    expect(saved.json().fields).toMatchObject(details);
    await db.prisma.media.create({ data: { draftId: draft.id, position: 0, status: 'ready' } });
    const posted = await seller.inject({
      method: 'POST',
      url: url + '/publish',
      payload: { version: saved.json().version },
    });
    expect(posted.statusCode, posted.body).toBe(200);
    listingId = posted.json().listingId;
    const base =
      '/api/v1/listings?type=gear&brand=Test%20Gear&gearSeason=winter&gearMaterial=textile-leather';
    for (const [sizes, total] of [
      ['&gearSizes=S&gearSizes=XXXL', 1],
      ['&gearSizes=S', 0],
    ] as const) {
      const result = await reader.inject(base + sizes);
      expect(result.json().total, result.body).toBe(total);
      if (total) expect(result.json().items[0]).toMatchObject(details);
    }
    const edit = await seller.inject({
      method: 'PATCH',
      url: '/api/v1/me/listings/' + listingId,
      payload: {
        version: 0,
        fields: { gearSizes: [], gearSeason: null, gearMaterial: null, brand: null },
      },
    });
    expect(edit.statusCode, edit.body).toBe(200);
    const listing = (await reader.inject('/api/v1/listings/' + listingId)).json();
    expect(listing.gearSizes).toEqual([]);
    for (const field of ['gearSeason', 'gearMaterial', 'brand'])
      expect(listing).not.toHaveProperty(field);
    const patch = (version: number, fields: object) =>
      seller.inject({
        method: 'PATCH',
        url: '/api/v1/me/listings/' + listingId,
        payload: { version, fields },
      });
    const helmet = await patch(1, {
      gearKind: 'helmet',
      gearGender: 'unisex',
      gearSubtype: 'modular',
      gearMaterial: 'carbon',
      gearSizes: ['L'],
    });
    expect(helmet.statusCode, helmet.body).toBe(200);
    for (const invalid of [
      { gearSizes: ['42'] },
      { gearSubtype: 'knee' },
      { gearSeason: 'winter' },
    ])
      expect((await patch(2, invalid)).statusCode).toBe(400);
    const boots = await patch(2, {
      brand: 'Boot maker fixture',
      gearMaterial: 'microfiber-tpu',
      gearKind: 'boots',
      gearSizes: ['42', '42.5'],
    });
    expect(boots.json()).toMatchObject({
      gearKind: 'boots',
      gearGender: 'unisex',
      gearSizes: ['42', '42.5'],
    });
    expect(boots.json()).not.toHaveProperty('gearSubtype');
    expect(boots.json().gearMaterial).toBe('microfiber-tpu');
    const brands = async (kind: string) =>
      (await reader.inject('/api/v1/listings/facets?type=gear&gearKind=' + kind)).json().brands;
    expect(await brands('boots')).toContain('Boot maker fixture');
    expect(await brands('helmet')).not.toContain('Boot maker fixture');
    const found = (
      await reader.inject(
        '/api/v1/listings?gearKind=boots&gearGender=unisex&gearSizes=42.5&gearMaterial=microfiber-tpu',
      )
    ).json();
    expect(found.items.map((row: { id: string }) => row.id)).toContain(listingId);
    const guard = await patch(3, {
      gearKind: 'protection',
      gearSubtype: 'neck',
      gearSizes: ['one-size'],
    });
    expect(guard.json()).toMatchObject({
      gearKind: 'protection',
      gearSubtype: 'neck',
      gearSizes: ['one-size'],
    });
    expect(
      (await reader.inject('/api/v1/listings?gearKind=protection&gearSubtype=neck')).json().items,
    ).toContainEqual(expect.objectContaining({ id: listingId }));
  });

  it.each(['sale', 'exchange', 'free'] as const)(
    'publishes a %s part with a catalog brand and part kind',
    async (dealMode) => {
      const { url, draft } = await start();
      const saved = await seller.inject({
        method: 'POST',
        url: url + '/messages',
        payload: {
          version: draft.version,
          clientMessageId: randomUUID(),
          fields: {
            type: 'part',
            partId: 'front-wheel',
            contactName: 'Олена',
            publicEmail: null,
            phone: '+380670000002',
            title: 'Колесо Honda',
            description: 'Описание',
            city: 'Киев',
            condition: 'used',
            brand: 'Honda',
            partKind: 'original',
            dealMode,
            ...(dealMode === 'sale' && { price: 100, currency: 'EUR', negotiable: true }),
          },
        },
      });
      expect(saved.statusCode, saved.body).toBe(200);
      await db.prisma.media.create({ data: { draftId: draft.id, position: 0, status: 'ready' } });
      const publication = await seller.inject({
        method: 'POST',
        url: url + '/publish',
        payload: { version: saved.json().version },
      });
      expect(publication.statusCode, publication.body).toBe(200);
      listingId = publication.json().listingId;
      expect((await reader.inject('/api/v1/listings/' + listingId)).json()).toMatchObject({
        dealMode,
        contactName: 'Олена',
        phone: '+380670000002',
        brand: 'Honda',
        partKind: 'original',
        price: dealMode === 'sale' ? 100 : 0,
        negotiable: dealMode === 'sale',
      });
    },
  );

  it('requires brand, model and mileage before publishing a motorcycle and accepts zero mileage', async () => {
    const { url, draft } = await start();
    const saved = await seller.inject({
      method: 'POST',
      url: url + '/messages',
      payload: {
        version: draft.version,
        clientMessageId: randomUUID(),
        fields: {
          type: 'motorcycle',
          motorcycle: { contact: 'Іван', email: 'moto@example.org' },
          title: 'Минимальное объявление',
          description: 'Описание',
          year: 2020,
          price: 2500,
        },
      },
    });
    let version = saved.json().version;
    const publish = () =>
      seller.inject({ method: 'POST', url: url + '/publish', payload: { version } });
    for (const [key, value] of Object.entries({ brand: 'Honda', model: 'CB500', mileageKm: 0 })) {
      const rejected = await publish();
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json().fields).toContainEqual(expect.objectContaining({ path: key }));
      const answer = await seller.inject({
        method: 'POST',
        url: url + '/messages',
        payload: { version, clientMessageId: randomUUID(), fields: { [key]: value } },
      });
      expect(answer.statusCode).toBe(200);
      version = answer.json().version;
    }
    const result = await publish();
    expect(result.statusCode, result.body).toBe(200);
    listingId = result.json().listingId;
    expect((await reader.inject('/api/v1/listings/' + listingId)).json()).toMatchObject({
      year: 2020,
      price: 2500,
      contactName: 'Іван',
      publicEmail: 'moto@example.org',
      currency: 'USD',
    });
  });
  it('serves the selected imported variant only while the photo belongs to a public listing', async () => {
    const id = randomUUID();
    const storedUrl = '/api/v1/media/' + id;
    const url = '/api/v1/listing-photos/' + id;
    const { id: ownerListing } = await db.prisma.listing.create({
      data: {
        type: 'motorcycle',
        title: 'Imported photo test',
        sourceLabel: { create: { id, name: 'Test import ' + id } },
        externalId: id,
        description: 'Photo',
        price: 100,
        currency: 'USD',
        condition: 'used',
        city: 'Kyiv',
        imageUrl: storedUrl,
        imageUrls: [storedUrl],
        importedPhotos: {
          create: { id, image: Buffer.from('main'), thumbnail: Buffer.from('thumb') },
        },
      },
    });
    sourceId = id;
    listingId = ownerListing;
    expect((await reader.inject(url)).body).toBe('main');
    expect((await reader.inject(url + '/thumbnail')).body).toBe('thumb');
    const edit = { imageUrl: '/listing-placeholder.svg', imageUrls: [] };
    await db.prisma.listing.update({ where: { id: ownerListing }, data: edit });
    const detached = await reader.inject(url);
    expect(detached.statusCode).toBe(404);
    expect(detached.headers['cache-control']).toContain('no-store');
  });
  it('protects photos throughout publication, owner edits and sale, including concurrent retries', async () => {
    const { url, draft } = await start();
    const answer = await seller.inject({
      method: 'POST',
      url: url + '/messages',
      payload: {
        version: draft.version,
        clientMessageId: randomUUID(),
        fields,
      },
    });
    expect(answer.statusCode, answer.body).toBeLessThan(300);
    let version = answer.json().version;
    const publish = () =>
      seller.inject({ method: 'POST', url: url + '/publish', payload: { version } });

    const first = await reserve(url, version);
    expect((await upload(other, first.uploadUrl, photo)).statusCode).toBe(404);
    expect(
      (await upload(seller, first.uploadUrl, Buffer.from('invalid image'))).statusCode,
    ).toBeGreaterThanOrEqual(400);
    const ready = await upload(seller, first.uploadUrl, photo);
    expect(ready.statusCode, ready.body).toBeLessThan(300);
    version = ready.json().version;
    const firstPhoto = ready.json().media.find((m: { id: string }) => m.id === first.mediaId);
    expect(firstPhoto.status).toBe('ready');
    expect((await upload(seller, first.uploadUrl, photo)).json().version).toBe(version);
    expect((await other.inject(firstPhoto.imageUrl)).statusCode).toBe(404);
    expect((await reader.inject(firstPhoto.thumbnailUrl)).statusCode).toBe(404);

    const privateCover = await seller.inject(firstPhoto.imageUrl);
    expect(privateCover.statusCode).toBe(200);
    expect(privateCover.headers['cache-control']).toBe('private, no-store');
    const publicDraft = await seller.inject('/api/v1/listing-photos/' + first.mediaId);
    expect(publicDraft.statusCode).toBe(404);
    expect(publicDraft.headers['cache-control']).toBe('private, no-store');
    const second = await reserve(url, version);
    const next = await upload(seller, second.uploadUrl, photo);
    expect(next.statusCode, next.body).toBeLessThan(300);
    const order = await seller.inject({
      method: 'PUT',
      url: url + '/media/order',
      payload: { version: next.json().version, ids: [second.mediaId, first.mediaId] },
    });
    expect(order.statusCode, order.body).toBeLessThan(300);
    const ordered = order.json();
    version = ordered.version;
    expect(ordered.media[0].id).toBe(second.mediaId);
    const mileage = await seller.inject({
      method: 'POST',
      url: url + '/messages',
      payload: { version, clientMessageId: randomUUID(), fields: { mileageKm: 0 } },
    });
    expect(mileage.statusCode).toBe(200);
    version = mileage.json().version;
    const attempts = await Promise.all([publish(), publish()]);
    listingId = attempts.find((reply) => reply.statusCode < 300)?.json().listingId;
    expect(listingId).toBeTruthy();
    for (const response of attempts) {
      expect(response.statusCode, response.body).toBeLessThan(300);
      expect(response.json().listingId).toBe(listingId);
    }
    expect((await publish()).json().listingId).toBe(listingId);
    const listing = (await reader.inject('/api/v1/listings/' + listingId)).json();
    expect(listing).toMatchObject({
      title: fields.title,
      motorcycle: fields.motorcycle,
      mileageKm: 0,
      price: fields.price,
      currency: fields.currency,
      imageUrls: ordered.media.map((m: { id: string }) => '/api/v1/listing-photos/' + m.id),
    });
    const cover = await reader.inject(listing.imageUrl);
    expect(cover.statusCode).toBe(200);
    expect(cover.headers['vercel-cache-tag']).toBe('listing-photos-' + listingId);
    expect(cover.headers['vercel-cdn-cache-control']).toContain('s-maxage=300');
    const validated = await reader.inject({
      url: listing.imageUrl,
      headers: { 'if-none-match': cover.headers.etag },
    });
    expect(validated.statusCode).toBe(304);
    expect((await reader.inject(listing.imageUrl + '/thumbnail')).statusCode).toBe(200);
    expect((await sharp(cover.rawPayload).metadata()).format).toBe('webp');
    const visible = await reader.inject('/api/v1/listings?brand=Yamaha&model=MT-03&maxMileageKm=0');
    expect(visible.json().items.filter((row: { id: string }) => row.id === listingId)).toHaveLength(
      1,
    );
    const search = await reader.inject(
      '/api/v1/search?' + new URLSearchParams({ q: fields.title }),
    );
    expect(search.statusCode).toBe(200);
    expect(search.json().items).toContainEqual(
      expect.objectContaining({ id: listingId, type: 'listing', url: '/listings/' + listingId }),
    );
    expect((await seller.inject(url)).json()).toMatchObject({ status: 'published', listingId });

    const owned = '/api/v1/me/listings';
    const mine = await seller.inject(owned);
    expect(mine.statusCode, mine.body).toBe(200);
    const posted = mine.json().items.find((item: { id: string }) => item.id === listingId);
    expect(posted).toMatchObject({
      version: 0,
      status: 'published',
      imageUrl: ordered.media[0].imageUrl,
    });
    const change = (actor: Actor, payload: object) =>
      actor.inject({ method: 'PATCH', url: owned + '/' + listingId, payload });
    expect((await reader.inject(owned)).statusCode).toBe(401);
    expect((await change(other, { version: 0, status: 'sold' })).statusCode).toBe(404);
    expect((await other.inject(owned)).json().items).not.toContainEqual(
      expect.objectContaining({ id: listingId }),
    );

    const correction = {
      version: 0,
      fields: { title: 'Yamaha MT-03 после ТО', price: 3000, mileageKm: 75 },
    };
    const results = await Promise.all([change(seller, correction), change(seller, correction)]);
    expect(results.map((reply) => reply.statusCode).sort()).toEqual([200, 409]);
    expect((await reader.inject('/api/v1/listings/' + listingId)).json()).toMatchObject(
      correction.fields,
    );
    for (const invalid of [
      { mileageKm: false },
      { mileageKm: -2 },
      { price: null },
      { city: '  ' },
      { partId: 'front-wheel' },
    ]) {
      expect((await change(seller, { version: 1, fields: invalid })).statusCode).toBe(400);
    }

    const sold = await change(seller, { version: 1, status: 'sold' });
    expect(sold.statusCode, sold.body).toBe(200);
    expect(purge).toHaveBeenCalledWith('listing-photos-' + listingId, {
      revalidationDeadlineSeconds: 0,
    });
    expect(sold.json()).toMatchObject({ status: 'sold', version: 2, imageUrls: posted.imageUrls });
    expect((await reader.inject('/api/v1/listings/' + listingId)).statusCode).toBe(404);
    expect((await reader.inject(listing.imageUrl)).statusCode).toBe(404);
    expect((await other.inject(listing.imageUrl)).statusCode).toBe(404);
    expect((await seller.inject(listing.imageUrl)).statusCode).toBe(404);
    expect((await seller.inject(posted.imageUrl)).statusCode).toBe(200);
    expect(
      (
        await reader.inject({
          url: listing.imageUrl,
          headers: { 'if-none-match': cover.headers.etag },
        })
      ).statusCode,
    ).toBe(404);
    const archived = await change(seller, { version: 2, status: 'archived' });
    expect(archived.statusCode, archived.body).toBe(200);
    expect((await seller.inject(owned)).json().items).toContainEqual(
      expect.objectContaining({
        id: listingId,
        status: 'archived',
        version: 3,
      }),
    );
  });
});
