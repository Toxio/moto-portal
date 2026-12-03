import sharp from 'sharp';
import { cleanupEventPhotos } from '../src/event-photos.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

describe.skipIf(!process.env.TEST_DATABASE_URL)(
  'event moderation and journal with PostgreSQL',
  () => {
    let db: ReturnType<typeof connectDatabase>, app: Awaited<ReturnType<typeof buildApp>>;
    const users: string[] = [],
      places: string[] = [],
      models: string[] = [],
      videos: string[] = [];
    const title = 'Пробег ' + randomUUID();
    async function session(userId: string) {
      const token = randomBytes(32).toString('hex');
      await db.prisma.session.create({
        data: {
          id: createHash('sha256').update(token).digest('hex'),
          userId,
          provider: 'google',
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      const cookie = 'la_moto_account=' + token;
      const me = await app.inject({ url: '/api/v1/me', headers: { cookie } });
      return { cookie, 'x-csrf-token': me.json().csrfToken as string };
    }
    async function account(role: 'user' | 'admin') {
      const { id } = await db.prisma.user.create({ data: { nickname: role, role } });
      users.push(id);
      return { id, headers: await session(id) };
    }
    let author: Awaited<ReturnType<typeof account>>, admin: typeof author;
    const objects = new Map<string, Buffer>();
    const storage = {
      async put(key: string, _variant: string, bytes: Buffer) {
        objects.set(key, bytes);
      },
      async get(key: string) {
        const bytes = objects.get(key);
        if (!bytes) throw Error('Object missing');
        return bytes;
      },
      async remove(key: string) {
        objects.delete(key);
      },
    };
    beforeAll(async () => {
      db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
      app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false, storage });
      author = await account('user');
      admin = await account('admin');
    });
    afterAll(async () => {
      if (db)
        await db.prisma.$transaction([
          db.prisma.mapPlace.deleteMany({
            where: { OR: [{ id: { in: places } }, { authorId: { in: users } }] },
          }),
          db.prisma.eventPhoto.deleteMany({ where: { ownerId: { in: users } } }),
          db.prisma.portalEvent.deleteMany({ where: { authorId: { in: users } } }),
          db.prisma.journalModel.deleteMany({ where: { id: { in: models } } }),
          db.prisma.journalVideo.deleteMany({ where: { id: { in: videos } } }),
          db.prisma.staffAuditLog.deleteMany({ where: { actorId: { in: users } } }),
          db.prisma.user.deleteMany({ where: { id: { in: users } } }),
        ]);
      await app?.close();
      await db?.prisma.$disconnect();
    });
    function manage(url: string, payload: object) {
      return app.inject({
        method: 'POST',
        url: '/admin/api/resources/' + url,
        headers: admin.headers,
        payload,
      });
    }
    it('moderates map applications, keeps contacts private and supports direct admin placement', async () => {
      const own = '/api/v1/me/map-places';
      const nearby = '/api/v1/map/places?west=30&east=31&south=50&north=51';
      const fields = {
        title: 'Map ' + randomUUID(),
        address: 'Kyiv, 10',
        region: 'Киев и область',
        kind: 'shop',
        lat: 50.45,
        lng: 30.52,
        description: 'Moto parts',
        contactEmail: 'staff@example.test',
      };
      const payload = { ...fields, requestKey: randomUUID() };
      expect((await app.inject({ method: 'POST', url: own, payload })).statusCode).toBe(401);
      const send = () => app.inject({ method: 'POST', url: own, payload, headers: author.headers });
      const result = await send();
      expect(result.statusCode, result.body).toBe(201);
      const { id } = result.json();
      expect((await send()).json().id).toBe(id);
      const visible = async (url = nearby) =>
        (await app.inject(url)).json().items as { id: string }[];
      expect(await visible()).not.toContainEqual(expect.objectContaining({ id }));
      const mine = async () =>
        (await app.inject({ url: own, headers: author.headers })).json().items;
      expect(await mine()).toContainEqual({
        id,
        title: fields.title,
        state: 'pending',
        reason: '',
      });
      const route = 'MapPlace/records/' + id + '/edit';
      expect(
        (
          await app.inject({
            url: '/admin/api/resources/' + route,
            method: 'POST',
            headers: author.headers,
            payload: { ...fields, state: 'approved', paymentConfirmed: true },
          })
        ).statusCode,
      ).toBe(403);
      const unpaid = await manage(route, { ...fields, state: 'approved' });
      expect(
        unpaid.json().record?.errors?.paymentConfirmed ?? unpaid.json().message,
        unpaid.body,
      ).toBeTruthy();
      const approved = await manage(route, {
        ...fields,
        state: 'approved',
        paymentConfirmed: 'true',
      });
      expect(approved.json().record?.errors, approved.body).toEqual({});
      const pin = (await visible(nearby + '&kind=shop')).find((p) => p.id === id);
      expect(pin).toMatchObject({ title: fields.title, lat: 50.45, paymentConfirmed: true });
      expect(pin).not.toHaveProperty('contactEmail');
      expect(await visible(nearby + '&kind=workshop')).not.toContainEqual(
        expect.objectContaining({ id }),
      );
      expect(await visible(nearby.replace('south=50', 'south=50.9'))).not.toContainEqual(
        expect.objectContaining({ id }),
      );
      const rejected = await manage(route, {
        ...fields,
        state: 'rejected',
        reason: 'Уточните адрес',
      });
      expect(rejected.json().record?.errors, rejected.body).toEqual({});
      expect(await visible()).not.toContainEqual(expect.objectContaining({ id }));
      expect(await mine()).toContainEqual({
        id,
        title: fields.title,
        state: 'rejected',
        reason: 'Уточните адрес',
      });
      for (const kind of ['workshop', 'meetup', 'shop']) {
        const created = await manage('MapPlace/actions/new', {
          ...fields,
          kind,
          lat: '50.45218',
          contactEmail: '',
          state: 'approved',
          paymentConfirmed: kind === 'shop',
        });
        expect(created.json().record?.errors, created.body).toEqual({});
        const direct = created.json().record.id;
        places.push(direct);
        expect(await visible()).toContainEqual(
          expect.objectContaining({ id: direct, kind, lat: 50.45218 }),
        );
        const removed = await manage('MapPlace/records/' + direct + '/delete', {});
        expect(removed.statusCode).toBe(200);
        expect(await visible()).not.toContainEqual(expect.objectContaining({ id: direct }));
      }
    });
    it('publishes the localized place card and its owned photo together', async () => {
      const photoId = randomUUID();
      const imageUrl = '/api/v1/event-photos/' + photoId;
      const bytes = await sharp({
        create: { width: 64, height: 64, channels: 3, background: 'green' },
      })
        .png()
        .toBuffer();
      const uploaded = await app.inject({
        method: 'PUT',
        url: imageUrl,
        headers: { ...author.headers, 'content-type': 'image/png' },
        payload: bytes,
      });
      expect(uploaded.statusCode).toBe(200);
      const fields = {
        title: 'Мастерская',
        titleUk: 'Майстерня',
        address: 'Киев',
        addressUk: 'Київ',
        description: 'Сервис',
        descriptionUk: 'Сервіс',
        kind: 'workshop',
        region: 'Киев и область',
        lat: 50.45,
        lng: 30.52,
        website: 'https://example.org/',
        contactEmail: 'test@example.org',
      };
      const submit = (headers: typeof author.headers, payload: object) =>
        app.inject({ method: 'POST', url: '/api/v1/me/map-places', headers, payload });
      const data = { ...fields, photoId, requestKey: randomUUID() };
      expect(
        (await submit(author.headers, { ...data, website: 'javascript:void(0)' })).statusCode,
      ).toBe(400);
      expect((await submit(admin.headers, data)).statusCode).toBe(400);
      const created = await submit(author.headers, data);
      expect(created.statusCode, created.body).toBe(201);
      const { id } = created.json();
      expect((await submit(author.headers, data)).json().id).toBe(id);
      expect((await app.inject(imageUrl)).statusCode).toBe(404);
      const edit = 'MapPlace/records/' + id + '/edit';
      expect(
        (await manage(edit, { ...fields, imageUrl, state: 'approved' })).json().record.errors,
      ).toEqual({});
      for (const [lang, title, address, description] of [
        ['uk', fields.titleUk, fields.addressUk, fields.descriptionUk],
        ['ru', fields.title, fields.address, fields.description],
      ]) {
        const result = await app.inject({
          url: '/api/v1/map/places?west=30&east=31&south=50&north=51',
          headers: { 'accept-language': lang },
        });
        expect(result.json().items).toContainEqual(
          expect.objectContaining({
            id,
            title,
            address,
            description,
            imageUrl,
            website: fields.website,
          }),
        );
      }
      expect((await app.inject(imageUrl)).statusCode).toBe(200);
      expect(
        (await manage(edit, { ...fields, imageUrl: '', state: 'approved' })).json().record.errors,
      ).toEqual({});
      expect((await app.inject(imageUrl)).statusCode).toBe(404);
    });
    it('uses the live type dictionary in both languages and keeps referenced types', async () => {
      const payload = { name: 'Мотоклуб', nameUk: 'Мотоклуб UA', icon: '🎸' };
      const created = await manage('MapPlaceType/actions/new', payload);
      expect(created.json().record?.errors, created.body).toEqual({});
      const id = created.json().record.id;
      let placeId: string | undefined;
      const nearby = '/api/v1/map/places?west=30&east=31&south=50&north=51&kind=' + id;
      try {
        const types = async (lang: string) =>
          (
            await app.inject({
              url: '/api/v1/map/place-types',
              headers: { 'accept-language': lang },
            })
          ).json().items;
        expect(await types('ru')).toContainEqual({ value: id, label: payload.name, icon: '🎸' });
        expect(await types('uk')).toContainEqual({ value: id, label: payload.nameUk, icon: '🎸' });
        const data = {
          title: 'Клуб',
          kind: id,
          region: 'Киев и область',
          address: 'Київ, 12',
          lat: 50.46,
          lng: 30.55,
          requestKey: randomUUID(),
          contactEmail: 'test@example.test',
        };
        const submit = (kind: string) =>
          app.inject({
            method: 'POST',
            url: '/api/v1/me/map-places',
            headers: author.headers,
            payload: { ...data, kind },
          });
        expect((await submit('no-such-type')).statusCode).toBe(400);
        const row = await submit(id);
        expect(row.statusCode, row.body).toBe(201);
        placeId = row.json().id;
        expect(
          (await manage('MapPlaceType/records/' + id + '/delete', {})).json().notice.type,
        ).toBe('error');
        const approved = await manage('MapPlace/records/' + placeId + '/edit', {
          ...data,
          state: 'approved',
        });
        expect(approved.json().record.errors).toEqual({});
        const edit = await manage('MapPlaceType/records/' + id + '/edit', {
          nameUk: 'Мотоклуб Києва',
          icon: '🎵',
        });
        expect(edit.json().record.errors, edit.body).toEqual({});
        expect((await app.inject(nearby)).json().items[0]).toMatchObject({
          kind: id,
          kindLabel: 'Мотоклуб Києва',
          icon: '🎵',
        });
        await manage('MapPlace/records/' + placeId + '/delete', {});
        expect(
          (await manage('MapPlaceType/records/' + id + '/delete', {})).json().notice.type,
        ).toBe('success');
        expect(await types('uk')).not.toContainEqual(expect.objectContaining({ value: id }));
      } finally {
        if (placeId) await db.prisma.mapPlace.deleteMany({ where: { id: placeId } });
        await db.prisma.mapPlaceType.deleteMany({ where: { id } });
      }
    });
    it('keeps pending events private and publishes once, including across the end boundary', async () => {
      const url = '/api/v1/event-submissions',
        payload = {
          title,
          description: title,
          date: new Date(Date.now() - 86400000).toISOString(),
          endDate: new Date(Date.now() + 86400000).toISOString(),
          timezone: 'Europe/Kyiv',
          city: 'Киев',
          location: 'Клуб',
        };
      const submit = () => app.inject({ method: 'POST', url, headers: author.headers, payload });
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            headers: author.headers,
            payload: { ...payload, endDate: payload.date },
          })
        ).statusCode,
      ).toBe(400);
      const created = await submit();
      expect(created.statusCode, created.body).toBe(201);
      const id = created.json().id,
        detail = '/api/v1/events/' + id;
      expect((await app.inject(detail)).statusCode).toBe(404);
      const mine = '/api/v1/me/event-submissions';
      expect((await app.inject({ url: mine, headers: author.headers })).json().items[0].id).toBe(
        id,
      );
      expect((await app.inject({ url: mine, headers: admin.headers })).json().items).toHaveLength(
        0,
      );
      const edit = 'PortalEvent/records/' + id + '/edit';
      const queue = await app.inject({
        url: '/admin/api/resources/PortalEvent/actions/list',
        headers: admin.headers,
        query: { 'filters.state': 'pending' },
      });
      expect(queue.statusCode, queue.body).toBe(200);
      expect(queue.json().records.map((r: { id: string }) => r.id)).toContain(id);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/admin/api/resources/' + edit,
            headers: author.headers,
            payload: { state: 'approved' },
          })
        ).statusCode,
      ).toBe(403);
      const accepted = await manage(edit, { state: 'approved' });
      expect(accepted.json().record?.errors, accepted.body).toEqual({});
      const repeat = await manage(edit, { state: 'approved' });
      expect(repeat.json().record?.errors?.state ?? repeat.json().message).toBeTruthy();
      const ids = async (period: string) =>
        (await app.inject('/api/v1/events?period=' + period))
          .json()
          .items.map((r: { id: string }) => r.id);
      expect(await ids('upcoming')).toContain(id);
      expect(await ids('past')).not.toContain(id);
      expect((await app.inject(detail)).json().title).toBe(title);
      expect(
        (await app.inject('/api/v1/search?' + new URLSearchParams({ q: title }))).json().related,
      ).toContainEqual({ title, url: '/events/' + id, type: 'Событие' });
      await db.prisma.portalEvent.update({ where: { id }, data: { endDate: new Date() } });
      expect(await ids('past')).toContain(id);
      expect(await ids('upcoming')).not.toContain(id);
      const rejected = (await submit()).json().id;
      const refused = await manage('PortalEvent/records/' + rejected + '/edit', {
        state: 'rejected',
        reason: 'Уточните место',
      });
      expect(refused.json().record.errors).toEqual({});
      expect(
        (await app.inject({ url: mine, headers: author.headers })).json().items[0].reason,
      ).toBe('Уточните место');
      expect((await app.inject('/api/v1/events/' + rejected)).statusCode).toBe(404);
    });
    it('attaches private uploads once, preserves their order and opens them after approval', async () => {
      const bytes = await sharp({
        create: { width: 96, height: 144, channels: 3, background: 'blue' },
      })
        .png()
        .toBuffer();
      const ids = [randomUUID(), randomUUID()];
      const visit = (id: string) => '/api/v1/event-photos/' + id;
      const send = (id: string, headers: Record<string, string>, payload = bytes) =>
        app.inject({
          method: 'PUT',
          url: visit(id),
          headers: { ...headers, 'content-type': 'image/png' },
          payload,
        });
      expect((await send(ids[0], {})).statusCode).toBe(401);
      expect((await send(ids[0], author.headers, Buffer.from('invalid'))).statusCode).toBe(400);
      for (const id of ids) {
        expect((await send(id, author.headers)).statusCode).toBe(200);
        expect((await app.inject(visit(id))).statusCode).toBe(404);
        expect((await app.inject({ url: visit(id), headers: admin.headers })).statusCode).toBe(200);
      }
      const other = await account('user');
      expect((await send(ids[0], other.headers)).statusCode).toBe(404);
      const payload = {
        submissionId: randomUUID(),
        photoIds: ids,
        title: 'Фотоотчёт',
        description: 'Проверка',
        date: '2027-06-01T10:00:00Z',
        endDate: '2027-06-01T15:00:00Z',
        timezone: 'Europe/Kyiv',
        city: 'Киев',
        location: 'Клуб',
      };
      const submit = (headers: Record<string, string>) =>
        app.inject({ method: 'POST', url: '/api/v1/event-submissions', payload, headers });
      expect((await submit(other.headers)).statusCode).toBe(400);
      const result = await submit(author.headers);
      expect(result.statusCode, result.body).toBe(201);
      const id = result.json().id;
      expect((await submit(author.headers)).json().id).toBe(id);
      expect((await app.inject({ url: visit(ids[0]), headers: other.headers })).statusCode).toBe(
        404,
      );
      await manage('PortalEvent/records/' + id + '/edit', { state: 'approved' });
      expect((await app.inject('/api/v1/events/' + id)).json()).toMatchObject({
        imageUrl: visit(ids[0]),
        gallery: [visit(ids[1])],
      });
      const image = await app.inject(visit(ids[0]));
      expect(image.statusCode).toBe(200);
      expect(await sharp(image.rawPayload).metadata()).toMatchObject({
        format: 'webp',
        width: 96,
        height: 144,
      });
      const orphan = randomUUID();
      await send(orphan, author.headers);
      await db.prisma.eventPhoto.update({
        where: { id: orphan },
        data: { createdAt: new Date(0) },
      });
      await cleanupEventPhotos(db.prisma, storage);
      expect(objects.has('event-' + orphan)).toBe(false);
      expect((await app.inject(visit(ids[0]))).statusCode).toBe(200);
    });
    it('supports journal CRUD, precise model search, private cross-session favorites and videos', async () => {
      const data = {
        brand: 'Honda',
        model: 'QA' + randomUUID(),
        type: 'sport',
        country: 'Япония',
        countryUk: 'Японія',
        descriptionUk: 'Дорожній мотоцикл',
        year: 2025,
        power: 75,
        engineVolume: 649,
        description: 'Дорожный мотоцикл',
        imageUrl: 'https://example.org/honda.jpg',
      };
      const create = await manage('JournalModel/actions/new', data);
      expect(create.json().record?.errors, create.body).toEqual({});
      const id = create.json().record.id;
      models.push(id);
      const api = '/api/v1/journal/models',
        fav = '/api/v1/me/favorites/models';
      const ukrainian = await app.inject(api + '/' + id);
      expect(ukrainian.headers['content-language']).toBe('uk');
      expect(ukrainian.headers.vary).toContain('Accept-Language');
      expect(ukrainian.json()).toMatchObject({
        id,
        country: data.countryUk,
        description: data.descriptionUk,
      });
      const russian = await app.inject({
        url: api + '/' + id,
        headers: { 'accept-language': 'ru' },
      });
      expect(russian.json()).toMatchObject({
        id,
        country: data.country,
        description: data.description,
      });
      expect(
        (await app.inject(api + '?type=sport&brand=Honda&minVolume=600'))
          .json()
          .items.map((r: { id: string }) => r.id),
      ).toContain(id);
      expect(
        (await app.inject(api + '?minVolume=1000')).json().items.map((r: { id: string }) => r.id),
      ).not.toContain(id);
      expect(
        (
          await app.inject(
            '/api/v1/search?' + new URLSearchParams({ q: data.brand + ' ' + data.model }),
          )
        ).json().related[0].url,
      ).toBe('/journal/' + id);
      for (let i = 0; i < 2; i++)
        expect(
          (await app.inject({ method: 'PUT', url: fav + '/' + id, headers: author.headers }))
            .statusCode,
        ).toBe(204);
      expect(
        (await app.inject({ url: fav, headers: await session(author.id) })).json().items,
      ).toEqual([id]);
      expect((await app.inject({ url: fav, headers: admin.headers })).json().items).toEqual([]);
      expect(
        (await app.inject({ method: 'DELETE', url: fav + '/' + id, headers: author.headers }))
          .statusCode,
      ).toBe(204);
      await manage('JournalModel/records/' + id + '/edit', { ...data, power: 76 });
      expect((await app.inject(api + '/' + id)).json().power).toBe(76);
      const video = {
        title: 'Тест видео',
        youtubeId: randomUUID().slice(0, 11),
        channel: 'Клуб',
        description: 'На дороге',
      };
      const v = await manage('JournalVideo/actions/new', video);
      expect(v.json().record?.errors, v.body).toEqual({});
      const vid = v.json().record.id;
      videos.push(vid);
      await manage('JournalVideo/records/' + vid + '/edit', {
        ...video,
        title: 'Обновлённое видео',
      });
      expect((await app.inject('/api/v1/journal/videos')).json().items).toContainEqual({
        ...video,
        id: vid,
        title: 'Обновлённое видео',
      });
      for (const [resource, key] of [
        ['JournalVideo', vid],
        ['JournalModel', id],
      ])
        expect((await manage(resource + '/records/' + key + '/delete', {})).statusCode).toBe(200);
      expect((await app.inject(api + '/' + id)).statusCode).toBe(404);
    });
  },
);
