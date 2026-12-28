import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { UserRole } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

const resources = '/admin/api/resources';
const origin = 'http://localhost:5173';

describe.skipIf(!process.env.TEST_DATABASE_URL)('administrator panel with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>;
  let app: FastifyInstance;
  let member: Awaited<ReturnType<typeof account>>;
  let admin: Awaited<ReturnType<typeof account>>;
  const teamIds: string[] = [];
  const sample = randomUUID();
  const partIds = [sample];
  const title = 'Honda ' + randomUUID();
  const privateEmail = sample + '@example.invalid';

  async function account(role: UserRole) {
    const token = randomBytes(32).toString('hex');
    const id = createHash('sha256').update(token).digest('hex');
    const user = await db.prisma.user.create({
      data: {
        nickname: 'Тест ' + role,
        email: role === 'user' ? privateEmail : null,
        role,
        sessions: {
          create: { id, provider: 'google', expiresAt: new Date(Date.now() + 60000 * 10) },
        },
      },
    });
    teamIds.push(user.id);
    return { id: user.id, cookie: 'la_moto_account=' + token, sessionId: id };
  }

  beforeAll(async () => {
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
    member = await account('user');
    admin = await account('admin');
    await db.prisma.bikePart.create({
      data: { id: sample, name: 'Поворотник', description: 'Указатель поворота' },
    });
    await createListing(member.id, sample, title);
  });

  function createListing(ownerId: string, id: string, title: string) {
    return db.prisma.listing.create({
      data: {
        id,
        ownerId,
        type: 'motorcycle',
        title,
        description: 'Тест панели',
        currency: 'UAH',
        price: 10000,
        condition: 'used',
        brand: 'Honda',
        model: 'CB500F',
        year: 2020,
        mileageKm: 3000,
        city: 'Київ',
        imageUrl: '/fixture.png',
      },
    });
  }

  afterAll(async () => {
    if (db) {
      await db.prisma.$transaction([
        db.prisma.staffAuditLog.deleteMany({ where: { actorId: { in: teamIds } } }),
        db.prisma.listing.deleteMany({ where: { ownerId: { in: teamIds } } }),
        db.prisma.bikePart.deleteMany({ where: { id: { in: partIds } } }),
        db.prisma.user.deleteMany({ where: { id: { in: teamIds } } }),
      ]);
      await app?.close();
      await db.prisma.$disconnect();
    }
  });

  const listing = resources + '/Listing';
  const part = resources + '/BikePart/records/' + sample;
  const listingRecord = listing + '/records/' + sample;
  function save(
    url: string,
    payload: object,
    headers: Record<string, string> = { cookie: admin.cookie, origin },
  ) {
    return app.inject({ method: 'POST', url: url + '/edit', headers, payload });
  }

  function editAudits(resource: string, recordId: string) {
    return db.prisma.staffAuditLog.count({
      where: { actorId: admin.id, resource, action: 'edit', recordId },
    });
  }

  it('restricts the page and resource API to current administrator sessions', async () => {
    for (const url of ['/admin', listing + '/actions/list', resources + '/User/actions/list']) {
      expect((await app.inject({ url, headers: { accept: 'application/json' } })).statusCode).toBe(
        401,
      );
      expect((await app.inject({ url, headers: { cookie: member.cookie } })).statusCode).toBe(403);
    }
    const entry = await app.inject({
      url: '/admin',
      headers: { cookie: admin.cookie, accept: 'text/html' },
    });
    expect(entry.statusCode).toBe(302);
    expect(entry.headers.location).toBe('/admin/resources/Listing');
    const reply = await app.inject({
      url: entry.headers.location!,
      headers: { cookie: admin.cookie, accept: 'text/html' },
    });
    expect(reply.statusCode).toBe(200);
    expect(reply.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(reply.rawPayload.subarray(0, 1024).toString()).toContain('<meta charset="utf-8">');
    expect(reply.headers['cache-control']).toContain('no-store');
  });

  it('accepts guest reports on published listings and lets only staff review them', async () => {
    const queue = '/admin/report-queue';
    const url = '/api/v1/listings/' + sample + '/reports';
    const send = (reason: string) => app.inject({ method: 'POST', url, payload: { reason } });
    expect((await send('   ')).statusCode).toBe(400);
    expect((await send('  Объявление скопировано  ')).statusCode).toBe(204);
    expect((await app.inject({ url: queue })).statusCode).toBe(401);
    expect((await app.inject({ url: queue, headers: { cookie: member.cookie } })).statusCode).toBe(
      403,
    );
    const headers = { cookie: admin.cookie, origin };
    const result = await app.inject({ url: queue, headers });
    const report = result
      .json()
      .rows.find((r: { listing: { id: string } }) => r.listing.id === sample);
    expect(report.reason).toBe('Объявление скопировано');
    expect(
      (await app.inject({ method: 'POST', url: queue, headers, payload: { id: report.id } }))
        .statusCode,
    ).toBe(204);
    const reviewed = await app.inject({ url: queue + '?reviewed=true', headers });
    expect(reviewed.json().rows.some((r: { id: string }) => r.id === report.id)).toBe(true);
    expect(
      await db.prisma.staffAuditLog.count({
        where: { recordId: report.id, actorId: admin.id, action: 'reviewed' },
      }),
    ).toBe(1);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/listings/missing/reports',
          payload: { reason: 'Ошибка' },
        })
      ).statusCode,
    ).toBe(404);
  });

  it('reviews a reported chat participant and records the staff decision', async () => {
    const chat = await db.prisma.listingChat.create({
      data: { buyerId: member.id, sellerId: admin.id },
    });
    try {
      const report = await db.prisma.chatReport.create({
        data: { chatId: chat.id, reporterId: member.id, peerId: admin.id, reason: 'Spam' },
      });
      const queue = '/admin/report-queue';
      const headers = { cookie: admin.cookie, origin };
      const response = await app.inject({ url: queue + '?kind=user', headers });
      expect(response.json().rows).toContainEqual(
        expect.objectContaining({
          id: report.id,
          reason: 'Spam',
          peer: expect.objectContaining({ id: admin.id }),
        }),
      );
      expect(
        (
          await app.inject({
            url: queue,
            method: 'POST',
            headers,
            payload: { id: report.id, kind: 'user' },
          })
        ).statusCode,
      ).toBe(204);
      expect(
        (await db.prisma.chatReport.findUniqueOrThrow({ where: { id: report.id } })).reviewed,
      ).toBe(true);
      expect(
        await db.prisma.staffAuditLog.count({
          where: { recordId: report.id, resource: 'ChatReport', actorId: admin.id },
        }),
      ).toBe(1);
    } finally {
      await db.prisma.listingChat.delete({ where: { id: chat.id } });
    }
  });

  it('queues Premium once, rejects with a reason, approves atomically and closes withdrawn requests', async () => {
    const id = randomUUID();
    await createListing(member.id, id, 'Premium test');
    const me = await app.inject({ url: '/api/v1/me', headers: { cookie: member.cookie } });
    const submit = () =>
      app.inject({
        method: 'POST',
        url: '/api/v1/me/listings/' + id + '/premium-request',
        headers: { cookie: member.cookie, 'x-csrf-token': me.json().csrfToken },
      });
    const queue = '/admin/premium-queue';
    const headers = { cookie: admin.cookie, origin };
    const decide = (requestId: string, decision: string, reason?: string) =>
      app.inject({
        method: 'POST',
        url: queue,
        headers,
        payload: { id: requestId, decision, reason },
      });
    expect((await app.inject({ url: queue, headers: { cookie: member.cookie } })).statusCode).toBe(
      403,
    );
    expect(
      (
        await app.inject({
          url: '/admin/pages/Premium',
          headers: { ...headers, accept: 'text/html' },
        })
      ).statusCode,
    ).toBe(200);
    const attempts = await Promise.all([submit(), submit()]);
    for (const result of attempts)
      expect(result.json().premiumRequest, result.body).toEqual({ state: 'pending', reason: null });
    expect(await db.prisma.premiumRequest.count({ where: { listingId: id } })).toBe(1);
    const list = await app.inject({ url: queue, headers });
    const first = list.json().rows.find((r: { listing: { id: string } }) => r.listing.id === id);
    expect(first.listing.owner.id).toBe(member.id);
    expect((await decide(first.id, 'rejected', '  ')).statusCode).toBe(400);
    expect((await decide(first.id, 'rejected', 'Проверьте фото')).statusCode).toBe(204);
    const owned = await app.inject({
      url: '/api/v1/me/listings',
      headers: { cookie: member.cookie },
    });
    expect(owned.json().items.find((l: { id: string }) => l.id === id).premiumRequest.reason).toBe(
      'Проверьте фото',
    );
    await submit();
    await db.prisma.listing.update({ where: { id }, data: { status: 'archived' } });
    expect(
      await db.prisma.premiumRequest.count({ where: { listingId: id, state: 'closed' } }),
    ).toBe(1);
    expect((await submit()).statusCode).toBe(409);
    await db.prisma.listing.update({ where: { id }, data: { status: 'published' } });
    await submit();
    const last = await db.prisma.premiumRequest.findFirstOrThrow({
      where: { listingId: id, state: 'pending' },
    });
    expect((await decide(last.id, 'approved')).statusCode).toBe(204);
    expect((await decide(last.id, 'rejected', 'Поздно')).statusCode).toBe(409);
    expect((await db.prisma.listing.findUniqueOrThrow({ where: { id } })).isPremium).toBe(true);
    expect((await submit()).statusCode).toBe(409);
    await db.prisma.listing.delete({ where: { id } });
  });

  it('returns each contact email in the administrator user list and omits it from search', async () => {
    const headers = { cookie: admin.cookie };
    const url = resources + '/User/actions';
    for (const [id, email] of [
      [member.id, privateEmail],
      [admin.id, null],
    ] as const) {
      const list = await app.inject({ url: url + '/list', headers, query: { 'filters.id': id } });
      expect(list.statusCode, list.body).toBe(200);
      expect(list.json().records).toMatchObject([{ id, params: { email } }]);
    }
    const search = await app.inject({
      url: url + '/search/' + member.id,
      headers,
      query: { searchProperty: 'id' },
    });
    expect(search.statusCode, search.body).toBe(200);
    expect(search.json().records).toMatchObject([{ id: member.id }]);
    expect(search.json().records[0].params).not.toHaveProperty('email');
    expect(search.body).not.toContain(privateEmail);
  });

  it('shows freshly published listings in search, list and detail, exposing only approved fields', async () => {
    const headers = { cookie: admin.cookie };
    for (const term of [sample, title]) {
      const found = await app.inject({
        url: listing + '/actions/search/' + encodeURIComponent(term),
        headers,
      });
      expect(found.statusCode, found.body).toBe(200);
      expect(found.json().records).toContainEqual(expect.objectContaining({ id: sample }));
    }
    const list = await app.inject({
      url: listing + '/actions/list',
      headers,
      query: { 'filters.ownerId': member.id, 'filters.status': 'published' },
    });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().records.map((r: { id: string }) => r.id)).toEqual([sample]);
    const old = await app.inject({
      url: listing + '/actions/list',
      headers,
      query: { 'filters.ownerId': member.id, 'filters.publishedAt~~to': '2000-01-01T00:00:00Z' },
    });
    expect(old.statusCode, old.body).toBe(200);
    expect(old.json().records).toEqual([]);
    const detail = await app.inject({ url: listing + '/records/' + sample + '/show', headers });
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json().record.params).toMatchObject({ title, status: 'published' });
    expect(detail.json().record.params).not.toHaveProperty('revision');
    expect(detail.body).not.toContain(privateEmail);
    const person = await app.inject({
      url: resources + '/User/records/' + member.id + '/show',
      headers,
    });
    expect(person.statusCode, person.body).toBe(200);
    expect(person.json().record.params).toMatchObject({ email: privateEmail });

    const events = await db.prisma.staffAuditLog.findMany({ where: { actorId: admin.id } });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ resource: 'Listing', action: 'search', recordId: null }),
        expect.objectContaining({ resource: 'Listing', action: 'list', recordId: null }),
        expect.objectContaining({
          resource: 'Listing',
          action: 'show',
          recordId: sample,
          createdAt: expect.any(Date),
        }),
        expect.objectContaining({ resource: 'User', action: 'show', recordId: member.id }),
      ]),
    );
  });

  it('blocks edits by ordinary users and retains the limits on admin actions', async () => {
    for (const url of [listingRecord, resources + '/User/records/' + member.id, part]) {
      const denied = await save(url, {}, { cookie: member.cookie, origin });
      expect(denied.statusCode, url).toBe(403);
    }
    for (const action of [
      '/records/' + sample + '/bulkDelete',
      '/bulk/bulkDelete?recordIds=' + sample,
    ]) {
      const reply = await app.inject({
        method: 'POST',
        url: listing + action,
        headers: { cookie: admin.cookie, origin },
        payload: {},
      });
      expect(reply.statusCode, action).toBe(403);
    }
  });

  it('deletes a listing for an admin while preserving its private conversation', async () => {
    const id = randomUUID();
    await createListing(member.id, id, 'Мотоцикл для проверки удаления');
    const chat = await db.prisma.listingChat.create({
      data: {
        listingId: id,
        buyerId: admin.id,
        sellerId: member.id,
        messageCount: 1,
        messages: {
          create: {
            senderId: admin.id,
            text: 'Есть вопрос',
            sequence: 1,
            clientMessageId: randomUUID(),
          },
        },
      },
    });
    try {
      const url = listing + '/records/' + id + '/delete';
      expect(
        (await app.inject({ method: 'POST', url, headers: { cookie: member.cookie, origin } }))
          .statusCode,
      ).toBe(403);
      expect(
        (await app.inject({ method: 'POST', url, headers: { cookie: admin.cookie } })).statusCode,
      ).toBe(403);
      expect((await app.inject({ url, headers: { cookie: admin.cookie } })).statusCode).toBe(403);
      const deleted = await app.inject({
        method: 'POST',
        url,
        headers: { cookie: admin.cookie, origin },
      });
      expect(deleted.json().notice?.type, deleted.body).toBe('success');
      expect(
        await db.prisma.staffAuditLog.count({
          where: { resource: 'Listing', action: 'delete', recordId: id, actorId: admin.id },
        }),
      ).toBe(1);
      expect((await app.inject('/api/v1/listings/' + id)).statusCode).toBe(404);
      const headers = { cookie: member.cookie };
      const owned = await app.inject({ url: '/api/v1/me/listings', headers });
      expect(owned.json().items.map((row: { id: string }) => row.id)).not.toContain(id);
      const adminList = await app.inject({
        url: listing + '/actions/list?filters.id=' + id,
        headers: { cookie: admin.cookie },
      });
      expect(adminList.json().records).toEqual([]);
      const historyUrl = '/api/v1/me/conversations/' + chat.id + '/messages';
      const history = await app.inject({ url: historyUrl, headers });
      expect(history.json().conversation.listing.status).toBe('archived');
      expect(history.json().items[0].text).toBe('Есть вопрос');
      const { csrfToken } = (await app.inject({ url: '/api/v1/me', headers })).json();
      const reply = await app.inject({
        method: 'POST',
        url: historyUrl,
        headers: { ...headers, 'x-csrf-token': csrfToken },
        payload: { clientMessageId: randomUUID(), text: 'Отвечаю после удаления' },
      });
      expect(reply.statusCode, reply.body).toBe(200);
    } finally {
      await db.prisma.listingChat.delete({ where: { id: chat.id } });
    }
  });

  it('publishes a listing from the admin form and audits the creation', async () => {
    const url = listing + '/actions/new';
    const headers = { cookie: admin.cookie, origin };
    const payload = {
      type: 'motorcycle',
      title: 'Honda CB500',
      description: 'Сервисная история',
      city: 'Киев',
      price: '4500.50',
      currency: 'EUR',
      condition: 'used',
      brand: 'Honda',
      model: 'CB500',
      year: '2021',
      mileageKm: '0',
      'imageUrls.0': '/fixture.png',
    };
    expect(
      (
        await app.inject({
          method: 'POST',
          url,
          headers: { cookie: member.cookie, origin },
          payload,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'POST', url, headers: { cookie: admin.cookie }, payload }))
        .statusCode,
    ).toBe(403);
    for (const changes of [
      { year: '' },
      { ownerId: member.id },
      { type: 'part', partId: 'missing' },
    ]) {
      const failed = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { ...payload, ...changes },
      });
      expect(failed.json().notice.type, failed.body).toBe('error');
    }
    const multipart = new FormData();
    for (const [key, value] of Object.entries(payload)) multipart.append(key, value);
    const body = new Response(multipart);
    const saved = await app.inject({
      method: 'POST',
      url,
      headers: { ...headers, 'content-type': body.headers.get('content-type')! },
      payload: Buffer.from(await body.arrayBuffer()),
    });
    expect(saved.json().notice.type, saved.body).toBe('success');
    const id = saved.json().record.id;
    expect((await app.inject('/api/v1/listings/' + id)).json()).toMatchObject({
      title: payload.title,
      sellerId: admin.id,
      mileageKm: 0,
      price: 4500.5,
      imageUrl: '/fixture.png',
    });
    expect(
      await db.prisma.staffAuditLog.count({
        where: { action: 'new', actorId: admin.id, recordId: id },
      }),
    ).toBe(1);
  });

  it('publishes a labelled external listing without a portal seller and protects the source in use', async () => {
    const headers = { cookie: admin.cookie, origin };
    const labels = resources + '/ListingSourceLabel';
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, headers, payload });
    const name = 'Source ' + randomUUID();
    const label = (await post(labels + '/actions/new', { name, nameUk: 'Джерело' })).json();
    expect(label.notice.type).toBe('success');
    const source = label.record.id;
    let id: string | undefined;
    try {
      const row = (
        await post(listing + '/actions/new', {
          type: 'motorcycle',
          title,
          description: 'Imported motorcycle',
          price: 1000,
          currency: 'USD',
          brand: 'Honda',
          model: 'CB500',
          year: 2020,
          mileageKm: 100,
          'imageUrls.0': '/fixture.png',
          source,
        })
      ).json();
      expect(row.notice.type).toBe('success');
      id = row.record.id;
      const item = (await app.inject('/api/v1/listings/' + id)).json();
      expect(item).toMatchObject({ source, sourceLabel: { ru: name, uk: 'Джерело' } });
      expect(item).not.toHaveProperty('sellerId');
      expect(
        await db.prisma.listing.findUniqueOrThrow({ where: { id }, select: { ownerId: true } }),
      ).toEqual({ ownerId: null });
      const { csrfToken } = (
        await app.inject({ url: '/api/v1/me', headers: { cookie: member.cookie } })
      ).json();
      const chat = await app.inject({
        method: 'POST',
        url: '/api/v1/me/conversations',
        headers: { cookie: member.cookie, 'x-csrf-token': csrfToken },
        payload: { listingId: id },
      });
      expect(chat.statusCode).toBe(403);
      expect(chat.json().code).toBe('EXTERNAL_LISTING');
      expect((await post(labels + '/records/' + source + '/delete', {})).json().notice.type).toBe(
        'error',
      );
      expect(
        (await save(labels + '/records/' + source, { nameUk: 'Оновлено' })).json().notice.type,
      ).toBe('success');
      expect(
        (await app.inject('/api/v1/listings?q=' + encodeURIComponent(title))).json().items,
      ).toContainEqual(expect.objectContaining({ id, sourceLabel: { ru: name, uk: 'Оновлено' } }));
    } finally {
      if (id) await db.prisma.listing.delete({ where: { id } });
      await db.prisma.listingSourceLabel.delete({ where: { id: source } });
    }
  });

  it('renders the listing photo editor as a list of URLs', async () => {
    const page = await app.inject({
      url: '/admin/resources/Listing/records/' + sample + '/edit',
      headers: { cookie: admin.cookie, accept: 'text/html' },
    });
    expect(page.statusCode).toBe(200);
    const state = page.body.match(/window\.REDUX_STATE = (.*);/)?.[1];
    expect(state).toBeDefined();
    const { resources } = JSON.parse(state!);
    const listing = resources.find((resource: { id: string }) => resource.id === 'Listing');
    expect(listing?.editProperties).toContainEqual(
      expect.objectContaining({ propertyPath: 'imageUrls', isArray: true }),
    );
  });

  it('changes a published listing and rejects stale admin and seller updates', async () => {
    const seller = await account('user');
    const bike = await createListing(seller.id, randomUUID(), 'Honda CB500');
    const editUrl = listing + '/records/' + bike.id;
    const publicUrl = '/api/v1/listings/' + bike.id;
    const headers = { cookie: admin.cookie };
    const form = await app.inject({ url: editUrl + '/edit', headers });
    expect(form.statusCode, form.body).toBe(200);
    const { params } = form.json().record;
    const { revision } = params;
    expect(Number(revision)).toBe(0);
    const newTitle = 'Honda CB500F ' + sample;
    const imageUrls = [
      'https://photos.example.invalid/front.jpg',
      'https://photos.example.invalid/side.jpg',
    ];
    const fields = {
      ...params,
      title: newTitle,
      mileageKm: 4900,
      price: '12345.67',
      isPremium: true,
      'imageUrls.0': imageUrls[0],
      'imageUrls.1': imageUrls[1],
    };
    const multipart = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (key !== 'imageUrls')
        multipart.append(key, value == null ? '__FORM_VALUE_NULL__' : String(value));
    }
    const body = new Response(multipart);
    const saved = await app.inject({
      method: 'POST',
      url: editUrl + '/edit',
      headers: { ...headers, origin, 'content-type': body.headers.get('content-type')! },
      payload: Buffer.from(await body.arrayBuffer()),
    });
    expect(saved.json().notice.type, saved.body).toBe('success');
    expect((await app.inject(publicUrl)).json()).toMatchObject({
      title: newTitle,
      mileageKm: 4900,
      price: 12345.67,
      isPremium: true,
      imageUrl: imageUrls[0],
      imageUrls,
    });
    const stale = await save(editUrl, { title: 'Старая версия', revision });
    expect(stale.json().notice.type, stale.body).toBe('error');
    const me = await app.inject({ url: '/api/v1/me', headers: { cookie: seller.cookie } });
    const staleOwner = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/listings/' + bike.id,
      headers: { cookie: seller.cookie, 'x-csrf-token': me.json().csrfToken },
      payload: { version: 0, fields: { title: 'Старая правка владельца' } },
    });
    expect(staleOwner.statusCode, staleOwner.body).toBe(409);
    expect((await save(editUrl, { status: 'sold' })).json().notice.type).toBe('success');
    expect((await app.inject(publicUrl)).statusCode).toBe(404);
    expect(await editAudits('Listing', bike.id)).toBe(2);
  });

  it('preserves the catalog rules when a listing changes type', async () => {
    const seller = await account('user');
    const bike = await createListing(seller.id, randomUUID(), 'Honda CB500');
    const url = listing + '/records/' + bike.id;
    const publicItem = () => app.inject('/api/v1/listings/' + bike.id);
    expect((await save(url, { type: 'part' })).json().notice.type).toBe('error');
    const part = await save(url, { type: 'part', partId: sample });
    expect(part.json().notice.type, part.body).toBe('success');
    const partItem = (await publicItem()).json();
    expect(partItem).toMatchObject({ type: 'part', category: 'parts', partId: sample });
    expect(partItem).not.toHaveProperty('mileageKm');
    const motor = await save(url, {
      type: 'motorcycle',
      brand: 'Honda',
      model: 'CB500',
      year: 2020,
      mileageKm: 900,
    });
    expect(motor.json().notice.type, motor.body).toBe('success');
    const motorcycle = (await publicItem()).json();
    expect(motorcycle).toMatchObject({ type: 'motorcycle', mileageKm: 900 });
    expect(motorcycle.category).not.toBe('parts');
    expect(motorcycle).not.toHaveProperty('partId');
  });

  it('edits profiles on the portal and applies role changes to live sessions', async () => {
    const user = await account('user');
    const url = resources + '/User/records/' + user.id;
    const profile = {
      nickname: 'Марина',
      city: 'Одеса',
      bikeIcon: '🏁',
      email: 'marina@example.invalid',
    };
    const saved = await save(url, { ...profile, role: 'admin' });
    expect(saved.json().notice.type, saved.body).toBe('success');
    const headers = { cookie: user.cookie };
    expect((await app.inject({ url: '/api/v1/me', headers })).json().user).toMatchObject({
      ...profile,
      role: 'admin',
    });
    expect((await app.inject({ url: listing + '/actions/list', headers })).statusCode).toBe(200);
    expect((await save(url, { role: 'user' })).json().notice.type).toBe('success');
    expect((await app.inject({ url: listing + '/actions/list', headers })).statusCode).toBe(403);
    expect(await editAudits('User', user.id)).toBe(2);
  });

  it('places email after the name in the user list and limits the password field to account creation', async () => {
    const headers = { cookie: admin.cookie, accept: 'text/html' };
    const page = await app.inject({ url: '/admin/resources/User/actions/new', headers });
    expect(page.statusCode).toBe(200);
    const state = JSON.parse(page.body.match(/window\.REDUX_STATE = (.*);/)![1]);
    const user = state.resources.find((r: { id: string }) => r.id === 'User');
    expect(
      user.listProperties.slice(0, 2).map((p: { propertyPath: string }) => p.propertyPath),
    ).toEqual(['nickname', 'email']);
    expect(user.showProperties).toContainEqual(expect.objectContaining({ propertyPath: 'email' }));
    expect(user.properties.password).toMatchObject({ type: 'password', isRequired: true });
    expect(user.editProperties).not.toContainEqual(
      expect.objectContaining({ propertyPath: 'password' }),
    );
    const action = user.resourceActions.find((a: { name: string }) => a.name === 'new');
    expect(action.layout.flatMap((item: { properties: string[] }) => item.properties)).toEqual([
      'nickname',
      'email',
      'role',
      'password',
    ]);
    const form = await app.inject({ url: resources + '/User/actions/new', headers });
    expect(form.json().record.params).toEqual({ role: 'user' });
  });

  it('creates password accounts for either role, audits once, and omits credentials from responses', async () => {
    const url = resources + '/User/actions/new';
    const headers = { cookie: admin.cookie, origin };
    for (const role of ['user', 'admin'] as const) {
      const email = randomUUID() + '@example.invalid';
      const password = randomUUID();
      const payload = { nickname: 'Новый райдер', email, password, role };
      const post = (fields: object, proof: Record<string, string> = headers) =>
        app.inject({ url, method: 'POST', headers: proof, payload: fields });
      expect((await post(payload, { cookie: member.cookie, origin })).statusCode).toBe(403);
      expect((await post(payload, { cookie: admin.cookie })).statusCode).toBe(403);
      for (const changes of [
        { role: 'editor' },
        { email: 'invalid' },
        { password: 'short' },
        { passwordHash: password },
      ]) {
        const invalid = await post({ ...payload, ...changes });
        expect(invalid.json().notice.type).toBe('error');
        expect(invalid.json().record.params).not.toHaveProperty('password');
        expect(invalid.body).not.toContain(password);
      }
      const multipart = new FormData();
      Object.entries(payload).forEach(([key, value]) => multipart.append(key, value));
      const body = new Response(multipart);
      const saved = await app.inject({
        method: 'POST',
        url,
        headers: { ...headers, 'content-type': body.headers.get('content-type')! },
        payload: Buffer.from(await body.arrayBuffer()),
      });
      expect(saved.json().notice.type).toBe('success');
      const id = saved.json().record.id;
      teamIds.push(id);
      expect(saved.json().record.params).toMatchObject({ nickname: payload.nickname, email, role });
      const login = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { origin },
        payload: { email, password },
      });
      expect(login.statusCode, login.body).toBe(200);
      expect(login.json().user).toMatchObject({ id, role });
      const cookie = login.cookies.find((c) => c.name === 'la_moto_account')!;
      const access = await app.inject({
        url: resources + '/User/actions/list',
        headers: { cookie: cookie.name + '=' + cookie.value },
      });
      expect(access.statusCode).toBe(role === 'admin' ? 200 : 403);
      const duplicate = await post({ ...payload, email: email.toUpperCase() });
      expect(duplicate.json().record.errors.email).toBeDefined();
      const detail = await app.inject({
        url: resources + '/User/records/' + id + '/show',
        headers,
      });
      for (const response of [saved, detail, duplicate]) {
        expect(response.body).not.toContain(password);
        expect(response.json().record.params).not.toHaveProperty('passwordHash');
        expect(response.json().record.params).not.toHaveProperty('password');
      }
      expect(
        await db.prisma.staffAuditLog.count({
          where: { actorId: admin.id, recordId: id, resource: 'User', action: 'new' },
        }),
      ).toBe(1);
    }
  });

  it('rejects changes to identifiers and protected fields without writing an audit entry', async () => {
    const user = await account('user');
    const invalid = [
      { resource: 'Listing', url: listingRecord, id: sample, data: { ownerId: admin.id } },
      {
        resource: 'User',
        url: resources + '/User/records/' + user.id,
        id: user.id,
        data: { createdAt: '2020-01-01' },
      },
      {
        resource: 'BikePart',
        url: part,
        id: sample,
        data: { id: 'changed-id', name: 'Changed', description: 'test' },
      },
    ];
    for (const { resource, url, id, data } of invalid) {
      const before = await editAudits(resource, id);
      const rejected = await save(url, data);
      expect(rejected.json().notice.type, rejected.body).toBe('error');
      expect(await editAudits(resource, id)).toBe(before);
    }
    expect((await db.prisma.listing.findUniqueOrThrow({ where: { id: sample } })).ownerId).toBe(
      member.id,
    );
  });

  it.each([
    ['GearBrand', 'brands'],
    ['GearMaterial', 'materials'],
  ])('manages %s entries and their equipment types', async (resource, key) => {
    const headers = { cookie: admin.cookie, origin };
    const base = resources + '/' + resource;
    const name = 'Тест ' + randomUUID();
    const create = await app.inject({
      method: 'POST',
      url: base + '/actions/new',
      headers,
      payload: { name, 'kinds.0': 'boots', 'kinds.1': 'gloves' },
    });
    expect(create.json().notice.type, create.body).toBe('success');
    const id = create.json().record.id;
    const record = base + '/records/' + id;
    const entries = async () => (await app.inject('/api/v1/gear-dictionaries')).json()[key];
    try {
      expect(await entries()).toContainEqual({ id, name, value: name, kinds: ['boots', 'gloves'] });
      const edit = await app.inject({
        method: 'POST',
        url: record + '/edit',
        headers,
        payload: { name: name + '!', nameUk: 'Переклад', 'kinds.0': 'helmet' },
      });
      expect(edit.json().notice.type, edit.body).toBe('success');
      expect(await entries()).toContainEqual({
        id,
        name: 'Переклад',
        value: name + '!',
        kinds: ['helmet'],
      });
      const russian = await app.inject({
        url: '/api/v1/gear-dictionaries',
        headers: { 'accept-language': 'ru-RU, uk;q=0.8' },
      });
      expect(russian.json()[key]).toContainEqual({
        id,
        name: name + '!',
        value: name + '!',
        kinds: ['helmet'],
      });
      expect(
        (
          await app.inject({
            method: 'POST',
            url: record + '/delete',
            headers: { cookie: member.cookie, origin },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (await app.inject({ method: 'POST', url: record + '/delete', headers })).json().notice.type,
      ).toBe('success');
      expect(await entries()).not.toContainEqual(expect.objectContaining({ id }));
    } finally {
      if (resource === 'GearBrand') await db.prisma.gearBrand.deleteMany({ where: { id } });
      else await db.prisma.gearMaterial.deleteMany({ where: { id } });
    }
  });

  it('manages motorcycle dictionaries from the admin and exposes edits through both type APIs', async () => {
    const headers = { cookie: admin.cookie, origin };
    const suffix = crypto.randomUUID();
    for (const resource of ['MotorcycleBrand', 'MotorcycleType']) {
      const brand = resource === 'MotorcycleBrand';
      const payload = brand
        ? { name: 'Марка ' + suffix }
        : { label: 'Тип ' + suffix, imageUrl: '/categories/sport.jpg' };
      const url = resources + '/' + resource + '/actions/new';
      const page = await app.inject({
        url: '/admin/resources/' + resource + '/actions/new',
        headers: { ...headers, accept: 'text/html' },
      });
      const state = JSON.parse(page.body.match(/window\.REDUX_STATE = (.*);/)![1]);
      expect(state.resources.find((r: { id: string }) => r.id === resource).navigation.name).toBe(
        'Dictionaries',
      );
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload,
            headers: { cookie: member.cookie, origin },
          })
        ).statusCode,
      ).toBe(403);
      const created = (await app.inject({ method: 'POST', url, payload, headers })).json();
      expect(created.notice.type).toBe('success');
      const id = created.record.id;
      try {
        const name = 'Изменено ' + suffix;
        const edit = await app.inject({
          method: 'POST',
          url: resources + '/' + resource + '/records/' + id + '/edit',
          headers,
          payload: brand ? { name } : { label: name },
        });
        expect(edit.json().notice.type).toBe('success');
        if (brand)
          expect((await app.inject('/api/v1/motorcycle-brands')).json().items).toContain(name);
        else
          for (const photos of [false, true])
            expect(
              (await app.inject('/api/v1/motorcycle-types' + (photos ? '/with-images' : ''))).json()
                .items,
            ).toContainEqual({ id, label: name, ...(photos && { imageUrl: payload.imageUrl }) });
        const url = resources + '/' + resource + '/records/' + id + '/delete';
        expect(
          (await app.inject({ method: 'POST', url, headers: { cookie: member.cookie, origin } }))
            .statusCode,
        ).toBe(403);
        const deleted = await app.inject({ method: 'POST', url, headers });
        expect(deleted.json().notice.type, deleted.body).toBe('success');
        expect(
          await db.prisma.staffAuditLog.count({
            where: { resource, recordId: id, action: 'delete', actorId: admin.id },
          }),
        ).toBe(1);
      } finally {
        if (brand) await db.prisma.motorcycleBrand.deleteMany({ where: { id } });
        else await db.prisma.motorcycleType.deleteMany({ where: { id } });
      }
    }
  });

  it('groups parts under dictionaries and lets only the administrator add a part', async () => {
    const url = resources + '/BikePart/actions/new';
    const headers = { cookie: admin.cookie, origin };
    const page = await app.inject({
      url: '/admin/resources/BikePart/actions/new',
      headers: { ...headers, accept: 'text/html' },
    });
    expect(page.statusCode).toBe(200);
    const state = JSON.parse(page.body.match(/window\.REDUX_STATE = (.*);/)![1]);
    const parts = state.resources.find((r: { id: string }) => r.id === 'BikePart');
    expect(parts.navigation.name).toBe('Dictionaries');
    expect(parts.resourceActions).toContainEqual(expect.objectContaining({ name: 'new' }));
    const payload = { name: 'Зеркало', description: 'Левое зеркало заднего вида' };
    const post = (headers: Record<string, string>, fields: object) =>
      app.inject({ method: 'POST', url, headers, payload: fields });
    expect((await post({ cookie: member.cookie, origin }, payload)).statusCode).toBe(403);
    expect((await post({ cookie: admin.cookie }, payload)).statusCode).toBe(403);
    expect(
      (await post(headers, { ...payload, name: '  ' })).json().record.errors.name,
    ).toBeDefined();
    const saved = (await post(headers, payload)).json();
    expect(saved.notice.type).toBe('success');
    const id = saved.record.id;
    partIds.push(id);
    const catalog = await app.inject('/api/v1/parts');
    expect(catalog.json().items).toContainEqual({ id, ...payload });
    expect(
      await db.prisma.staffAuditLog.count({
        where: { actorId: admin.id, resource: 'BikePart', action: 'new', recordId: id },
      }),
    ).toBe(1);
    const remove = () =>
      app.inject({
        method: 'POST',
        url: resources + '/BikePart/records/' + id + '/delete',
        headers,
      });
    const draft = await db.prisma.listingDraft.create({
      data: { ownerId: member.id, fields: { type: 'part', partId: id } },
    });
    try {
      expect((await remove()).json().notice.type).toBe('error');
      expect(await db.prisma.bikePart.findUnique({ where: { id } })).toBeTruthy();
    } finally {
      await db.prisma.listingDraft.delete({ where: { id: draft.id } });
    }
    expect((await remove()).json().notice.type).toBe('success');
    expect(await db.prisma.bikePart.findUnique({ where: { id } })).toBeNull();
  });

  it('requires CSRF proof and records a successful change to the public parts dictionary', async () => {
    const fields = { name: 'LED-поворотник', description: 'Светодиодный указатель' };
    const headers = { cookie: admin.cookie };
    for (const proof of [headers, { ...headers, origin: 'https://foreign.example' }]) {
      expect((await save(part, fields, proof)).statusCode).toBe(403);
    }
    const me = await app.inject({ url: '/api/v1/me', headers });
    const saved = await save(part, fields, { ...headers, 'x-csrf-token': me.json().csrfToken });
    expect(saved.json().notice.type, saved.body).toBe('success');
    const catalog = await app.inject('/api/v1/parts');
    expect(catalog.json().items).toContainEqual(expect.objectContaining({ id: sample, ...fields }));
    expect(await editAudits('BikePart', sample)).toBe(1);
  });

  it('checks current privileges and session revocation on every request', async () => {
    const temp = await account('admin');
    const list = () =>
      app.inject({ url: listing + '/actions/list', headers: { cookie: temp.cookie } });
    expect((await list()).statusCode).toBe(200);
    await db.prisma.user.update({ where: { id: temp.id }, data: { role: 'user' } });
    expect((await list()).statusCode).toBe(403);
    await db.prisma.session.delete({ where: { id: temp.sessionId } });
    expect((await list()).statusCode).toBe(401);
  });
});
