import { createHash, randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as webPush from 'web-push';
import * as pushSubscriptions from '../src/push-subscriptions.js';
import { notifyChatRecipient } from '../src/chat-push.js';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

vi.mock('web-push', { spy: true });

const path = '/api/v1/me/conversations';
type Actor = { id: string; headers: { cookie: string; 'x-csrf-token': string } };

describe.skipIf(!process.env.TEST_DATABASE_URL)(
  'private listing conversations with PostgreSQL',
  () => {
    let app: FastifyInstance;
    let db: ReturnType<typeof connectDatabase>;
    const userIds: string[] = [];
    beforeAll(async () => {
      db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
      app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
    });
    afterAll(async () => {
      if (db) {
        await db.prisma.$transaction([
          db.prisma.listingChat.deleteMany({ where: { buyerId: { in: userIds } } }),
          db.prisma.listing.deleteMany({ where: { ownerId: { in: userIds } } }),
          db.prisma.user.deleteMany({ where: { id: { in: userIds } } }),
        ]);
        await app?.close();
        await db.prisma.$disconnect();
      }
    });
    async function actor(nickname: string): Promise<Actor> {
      const token = randomBytes(32).toString('hex');
      const { id } = await db.prisma.user.create({
        data: {
          nickname,
          sessions: {
            create: {
              id: createHash('sha256').update(token).digest('hex'),
              provider: 'google',
              expiresAt: new Date(Date.now() + 600_000),
            },
          },
        },
        select: { id: true },
      });
      userIds.push(id);
      const cookie = 'la_moto_account=' + token;
      const { csrfToken } = (await app.inject({ url: '/api/v1/me', headers: { cookie } })).json();
      return { id, headers: { cookie, 'x-csrf-token': csrfToken } };
    }
    it('supports public forum reading, member posts and audited administrator moderation', async () => {
      const author = await actor('Райдер');
      const reader = await actor('Читатель форума');
      const admin = await actor('Модератор');
      await db.prisma.user.update({ where: { id: admin.id }, data: { role: 'admin' } });
      const root = '/api/v1/forum';
      const send = (url: string, payload: Record<string,unknown>, who?: Actor) =>
        app.inject({method:'POST',url:root+url,headers:who?.headers,payload});
      const get = (url: string, who?: Actor) => app.inject({url:root+url,headers:who?.headers});
      const topic = {category:'repair',title:'Выбор масла',body:'Поделитесь опытом'};
      expect((await send('/topics',topic)).statusCode).toBe(401);
      const created=await send('/topics',topic,author);
      expect(created.statusCode,created.body).toBe(200);
      const id=created.json().id;
      const path='/topics/'+id;
      const entry='/entries/'+id;
      const moderate=(action:string,who=admin)=>send(entry+'/moderate',{action,reason:'Проверка публикации'},who);
      const photo=await sharp({create:{width:80,height:80,channels:3,background:'black'}}).png().toBuffer();
      const reply=await send(path+'/replies',{body:'Фото детали',photo:'data:image/png;base64,'+photo.toString('base64')},reader);
      expect(reply.statusCode,reply.body).toBe(200);
      const replyId=(await get(path)).json().items[0].id;
      const photoPath='/entries/'+replyId+'/photo/thumb';
      expect((await get(photoPath)).statusCode).toBe(200);
      expect((await moderate('pin',author)).statusCode).toBe(403);
      expect((await moderate('pin')).statusCode).toBe(200);
      expect((await moderate('lock')).statusCode).toBe(200);
      expect((await send(path+'/replies',{body:'Ответ'},reader)).statusCode).toBe(409);
      expect((await moderate('unlock')).statusCode).toBe(200);
      for(let n=0;n<2;n++)await send(entry+'/like',{liked:true},reader);
      expect((await get(path)).json().topic).toMatchObject({pinned:true,_count:{likes:1,replies:1}});
      await send(entry+'/report',{reason:'Спам'},reader);
      const queue='/moderation?view=reports';
      expect((await get(queue,author)).statusCode).toBe(403);
      expect((await get(queue,admin)).json().items).toContainEqual(expect.objectContaining({id,reports:[{reason:'Спам',reportedRevision:0}]}));
      const history = '/moderation/history';
      expect((await get(history, reader)).statusCode).toBe(403);
      await send(entry+'/report',{reason:'Реклама'},author);
      expect((await moderate('hide')).statusCode).toBe(200);
      const reasons = [expect.objectContaining({reason:'Спам'}), expect.objectContaining({reason:'Реклама'})];
      const context = expect.objectContaining({ entryId: id, reason: 'Проверка публикации', reports: expect.arrayContaining(reasons) });
      expect((await get(history,admin)).json().items).toContainEqual(expect.objectContaining({ action: 'hide', forumContext: context }));
      expect((await get('/moderation?view=hidden',admin)).json().items).toContainEqual(expect.objectContaining({ id, decision: context }));
      expect((await get(queue,admin)).json().items.some((e:{id:number})=>e.id===id)).toBe(false);
      expect((await get(path)).statusCode).toBe(404);
      expect((await get(photoPath)).statusCode).toBe(404);
      expect((await get('/categories/repair')).json().items.some((e:{id:number})=>e.id===id)).toBe(false);
      expect((await get('/moderation?view=hidden',admin)).json().items).toContainEqual(expect.objectContaining({id}));
      expect((await moderate('restore')).statusCode).toBe(200);
      await send(entry+'/report',{reason:'Повторная жалоба'},reader);
      expect((await moderate('dismiss')).statusCode).toBe(200);
      const decisions = (await get(history,admin)).json().items;
      expect(decisions).toContainEqual(expect.objectContaining({action:'dismiss', forumContext:expect.objectContaining({entryId:id, reports:[expect.objectContaining({reason:'Повторная жалоба'})]})}));
      expect(decisions).toContainEqual(expect.objectContaining({action:'hide',forumContext:context}));
      expect((await get(path)).body).not.toContain('Повторная жалоба');
      expect((await moderate('mute')).statusCode).toBe(200);
      expect((await send('/topics',topic,author)).statusCode).toBe(403);
      expect((await moderate('unmute')).statusCode).toBe(200);
      expect((await send(path+'/replies',{body:'Снова здесь'},author)).statusCode).toBe(200);
      expect((await get(path)).statusCode).toBe(200);
      expect(await db.prisma.staffAuditLog.count({where:{actorId:admin.id,resource:'ForumEntry',action:'restore'}})).toBe(1);
    });
    it('edits owned forum entries for 24 hours and retains the reported text and photo', async () => {
      const owner = await actor('Автор теми');
      const other = await actor('Інший учасник');
      const admin = await actor('Адмін');
      await db.prisma.user.update({where:{id:admin.id},data:{role:'admin'}});
      const root = '/api/v1/forum';
      const send = (method:'POST'|'PATCH', url:string, payload:Record<string,unknown>, who:Actor) =>
        app.inject({method,url:root+url,headers:who.headers,payload});
      const get = (url:string, who:Actor) => app.inject({url:root+url,headers:who.headers});
      const image = await sharp({create:{width:8,height:8,channels:3,background:'red'}}).png().toBuffer();
      const photo = 'data:image/png;base64,'+image.toString('base64');
      const topic = (await send('POST','/topics',{category:'general',title:'Знайомство',body:'Початковий текст',photo},owner)).json();
      const url = '/entries/'+topic.id, thread='/topics/'+topic.id;
      const imageBefore = (await get(url+'/photo/full',owner)).rawPayload;
      const edit = {revision:0,title:'Новий заголовок',body:'Новий текст',photo:null};
      expect((await get(thread,owner)).json().topic.editUntil).toEqual(expect.any(Number));
      expect((await get(thread,other)).json().topic.editUntil).toBeNull();
      expect((await send('PATCH',url,edit,other)).statusCode).toBe(404);
      expect((await send('POST',url+'/report',{reason:'Перевірте фото',revision:0},other)).statusCode).toBe(200);
      const saved=await send('PATCH',url,edit,owner);
      expect(saved.statusCode,saved.body).toBe(200);
      expect((await get(thread,owner)).json().topic).toMatchObject({title:edit.title,body:edit.body,photo:null,revision:1,editedAt:expect.any(String)});
      expect((await send('PATCH',url,edit,owner)).statusCode).toBe(409);
      expect((await send('POST',url+'/report',{reason:'Застаріла версія',revision:0},other)).statusCode).toBe(409);
      await send('POST',url+'/moderate',{action:'dismiss'},admin);
      const evidence=url+'/reported/0';
      expect((await get(evidence+'/content',other)).statusCode).toBe(403);
      expect((await get(evidence+'/photo',other)).statusCode).toBe(403);
      expect((await get(evidence+'/content',admin)).json()).toEqual({title:'Знайомство',body:'Початковий текст',hasPhoto:true});
      expect((await get(evidence+'/photo',admin)).rawPayload).toEqual(imageBefore);
      await send('POST',thread+'/replies',{body:'Відповідь'},other);
      const reply='/entries/'+(await get(thread,other)).json().items[0].id;
      expect((await send('PATCH',reply,{body:'Нове фото',photo,revision:0},other)).statusCode).toBe(200);
      expect((await send('PATCH',reply,{body:'Мій коментар',revision:1},other)).statusCode).toBe(200);
      expect((await get(reply+'/photo/full',owner)).statusCode).toBe(200);
      await send('POST',url+'/moderate',{action:'lock'},admin);
      expect((await send('PATCH',reply,{body:'Закрито',revision:2},other)).statusCode).toBe(409);
      expect((await send('PATCH',url,{...edit,revision:1},owner)).statusCode).toBe(409);
      await send('POST',url+'/moderate',{action:'unlock'},admin);
      await db.prisma.forumEntry.update({where:{id:topic.id},data:{createdAt:new Date(Date.now()-86400000)}});
      expect((await send('PATCH',url,{...edit,revision:1},owner)).statusCode).toBe(403);
      expect((await get(thread,owner)).json().topic.editUntil).toBeNull();
    });
    async function listing(seller: Actor) {
      return (
        await db.prisma.listing.create({
          data: {
            ownerId: seller.id,
            type: 'motorcycle',
            title: 'Honda',
            description: 'Тест переписки',
            price: 900,
            currency: 'EUR',
            condition: 'used',
            city: 'Киев',
            imageUrl: '/bike.jpg',
          },
          select: { id: true },
        })
      ).id;
    }
    const open = (who: Actor, listingId: string) =>
      app.inject({ method: 'POST', url: path, headers: who.headers, payload: { listingId } });
    const inbox = (who: Actor, query = '') =>
      app.inject({ url: path + query, headers: who.headers });
    const history = (who: Actor, id: string, query = '') =>
      app.inject({ url: path + '/' + id + '/messages' + query, headers: who.headers });
    const send = (who: Actor, id: string, text: string, clientMessageId = randomUUID()) =>
      app.inject({
        method: 'POST',
        url: path + '/' + id + '/messages',
        headers: who.headers,
        payload: { text, clientMessageId },
      });
    async function setup() {
      const buyer = await actor('Покупатель');
      const seller = await actor('Продавец');
      const listingId = await listing(seller);
      const reply = await open(buyer, listingId);
      expect(reply.statusCode, reply.body).toBe(200);
      return { buyer, seller, listingId, chat: reply.json() };
    }
    it('sends one encrypted push after commit only to active recipient sessions', async () => {
      const { buyer, seller, chat, listingId } = await setup();
      const sessionId = async (userId: string) =>
        (await db.prisma.session.findFirstOrThrow({ where: { userId } })).id;
      const endpoint = () => 'https://fcm.googleapis.com/fcm/send/' + randomUUID();
      const keys = webPush.generateVAPIDKeys();
      const device = (sessionId: string) => ({
        sessionId,
        endpoint: endpoint(),
        p256dh: webPush.generateVAPIDKeys().publicKey,
        auth: randomBytes(16).toString('base64url'),
      });
      const receiver = device(await sessionId(seller.id));
      const sender = device(await sessionId(buyer.id));
      const expired = await db.prisma.session.create({
        data: {
          id: randomUUID(),
          userId: seller.id,
          provider: 'google',
          expiresAt: new Date(0),
        },
      });
      await db.prisma.pushSubscription.createMany({ data: [receiver, sender, device(expired.id)] });
      const config = vi
        .spyOn(pushSubscriptions, 'readPushConfig')
        .mockReturnValue({ ...keys, subject: 'mailto:ops@example.org' });
      const transport = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async () => new Response(null, { status: 201 }));
      const encrypted = vi.mocked(webPush.generateRequestDetails);
      encrypted.mockClear();
      try {
        const key = randomUUID();
        const [sent, retried] = await Promise.all([
          send(buyer, chat.id, 'Private content', key),
          send(buyer, chat.id, 'Private content', key),
        ]);
        expect(sent.statusCode, sent.body).toBe(200);
        expect(retried.json()).toEqual(sent.json());
        expect(transport).toHaveBeenCalledTimes(1);
        expect(transport.mock.calls[0][0]).toBe(receiver.endpoint);
        const notice = JSON.parse(String(encrypted.mock.calls[0][1]));
        expect(Number.isSafeInteger(notice.snapshotAt)).toBe(true);
        expect(notice).toEqual({
          type: 'chat-message',
          chatId: chat.id,
          recipientId: seller.id,
          messageId: sent.json().id,
          unreadCount: 1,
          snapshotAt: expect.any(Number),
        });

        const offeredId = await listing(buyer);
        await db.prisma.listing.update({
          where: { id: listingId },
          data: {
            motorcycle: { terms: ['Возможен обмен'] },
          },
        });
        const payload = {
          targetId: listingId,
          offeredId,
          requestKey: randomUUID(),
          payer: 'none',
          amount: 0,
          currency: 'USD',
        };
        const propose = (extra: object) =>
          app.inject({
            method: 'POST',
            url: '/api/v1/me/exchange-offers',
            headers: buyer.headers,
            payload: { ...payload, ...extra },
          });
        expect((await propose({})).statusCode).toBe(200);
        expect((await propose({})).statusCode).toBe(200);
        const offer = JSON.parse(String(encrypted.mock.calls[1][1]));
        expect(offer).toMatchObject({ chatId: chat.id, recipientId: seller.id, unreadCount: 2 });
        expect(
          (await propose({ editId: offer.messageId, requestKey: randomUUID() })).statusCode,
        ).toBe(200);
        expect(transport).toHaveBeenCalledTimes(2);

        // A provider rejecting an old subscription cannot remove the replacement.
        const replacement = device(receiver.sessionId);
        transport.mockImplementationOnce(async () => {
          await db.prisma.pushSubscription.update({
            where: { sessionId: receiver.sessionId },
            data: replacement,
          });
          return new Response(null, { status: 410 });
        });
        expect((await send(buyer, chat.id, 'Rotated')).statusCode).toBe(200);
        expect(
          await db.prisma.pushSubscription.findUnique({ where: { sessionId: receiver.sessionId } }),
        ).toEqual(replacement);

        transport.mockRejectedValueOnce(new Error('offline'));
        expect((await send(buyer, chat.id, 'Still saved')).statusCode).toBe(200);
        transport.mockResolvedValueOnce(new Response(null, { status: 410 }));
        expect((await send(buyer, chat.id, 'Expired endpoint')).statusCode).toBe(200);
        expect(
          await db.prisma.pushSubscription.findUnique({ where: { sessionId: receiver.sessionId } }),
        ).toBeNull();

        await db.prisma.session.delete({ where: { id: sender.sessionId } });
        transport.mockClear();
        expect((await send(seller, chat.id, 'Logged out recipient')).statusCode).toBe(200);
        expect(transport).not.toHaveBeenCalled();

        config.mockReturnValue(null);
        const query = vi.fn();
        const unusedDb = { $queryRaw: query } as unknown as typeof db.prisma;
        await notifyChatRecipient(
          unusedDb,
          { recipientId: buyer.id, chatId: chat.id, messageId: sent.json().id },
          app.log,
        );
        expect(query).not.toHaveBeenCalled();
      } finally {
        transport.mockRestore();
        config.mockRestore();
      }
    });
    it('shares community posts between members without creating private conversations', async () => {
      const author = await actor('Байкер');
      const reader = await actor('Читатель');
      const url = '/api/v1/community/general/messages';
      const payload = { clientMessageId: randomUUID(), text: 'Всем привет!' };
      const post = () => app.inject({ method: 'POST', url, headers: author.headers, payload });
      expect((await app.inject({ url })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(401);
      const noCsrf = await app.inject({
        method: 'POST', url, payload, headers: { cookie: author.headers.cookie },
      });
      expect(noCsrf.statusCode).toBe(403);
      const [first, retry] = await Promise.all([post(), post()]);
      expect(first.statusCode, first.body).toBe(200);
      expect(retry.statusCode, retry.body).toBe(200);
      expect(retry.json().id).toBe(first.json().id);
      const feed = await app.inject({ url, headers: reader.headers });
      expect(feed.statusCode).toBe(200);
      expect(feed.json().items.filter((m: { senderId: string }) => m.senderId === author.id))
        .toEqual([expect.objectContaining({ text: payload.text, sender: { nickname: 'Байкер' } })]);
      const older = await app.inject({ url, query: { before: String(first.json().id) }, headers: reader.headers });
      expect(older.json().items).not.toContainEqual(expect.objectContaining({ id: first.json().id }));
      expect((await inbox(reader)).json().items).toEqual([]);
    });
    it('shares captioned photos and photo-only messages with members of a community room', async () => {
      const author = await actor('Фотограф');
      const reader = await actor('Механик');
      const url = '/api/v1/community/general/messages';
      const png = await sharp({ create: { width: 500, height: 300, channels: 3, background: 'red' } })
        .png().toBuffer();
      const photo = 'data:image/png;base64,' + png.toString('base64');
      const upload = (photo: string, text = '', clientMessageId = randomUUID()) =>
        app.inject({ method: 'POST', url, headers: author.headers, payload: { clientMessageId, photo, text } });
      const caption = 'Новая деталь 🔧';
      const key = randomUUID();
      const saved = await upload(photo, caption, key);
      expect(saved.statusCode, saved.body).toBe(200);
      const { id } = saved.json();
      expect(saved.json()).toMatchObject({ photo: { width: 500, height: 300 }, text: caption });
      expect((await upload(photo, caption, key)).json().id).toBe(id);
      expect((await upload(photo, '', key)).statusCode).toBe(409);
      expect((await upload(photo)).statusCode).toBe(200);
      expect((await upload('data:image/png;base64,YmFk')).statusCode).toBe(400);
      for (const [variant, width] of [['thumb', 360], ['full', 500]] as const) {
        const path = url + '/' + id + '/photo/' + variant;
        expect((await app.inject({ url: path })).statusCode).toBe(401);
        const image = await app.inject({ url: path, headers: reader.headers });
        expect(image.statusCode, image.body).toBe(200);
        expect(image.headers['cache-control']).toContain('no-store');
        expect(await sharp(image.rawPayload).metadata()).toMatchObject({ format: 'webp', width });
        expect((await app.inject({ url: path.replace('/general/', '/rides/'), headers: reader.headers })).statusCode).toBe(400);
      }
      const history = await app.inject({ url, headers: reader.headers });
      expect(history.json().items).toContainEqual(saved.json());
      expect(history.body).not.toContain('base64');
    });
    it('rejects reading and posting to retired community rooms', async () => {
      const rider = await actor('Байкер');
      for (const room of ['repair', 'rides', 'unknown']) {
        const url = '/api/v1/community/' + room + '/messages';
        expect((await app.inject({ url, headers: rider.headers })).statusCode).toBe(400);
        const reply = await app.inject({
          method: 'POST', url, headers: rider.headers,
          payload: { text: 'Тест', clientMessageId: randomUUID() },
        });
        expect(reply.statusCode).toBe(400);
      }
    });
    it('publishes exchange terms, delivers one private message and lets either participant close the offer', async () => {
      const { buyer, seller, listingId, chat } = await setup();
      const offeredId = await listing(buyer);
      const stranger = await actor('Наблюдатель');
      const endpoint = '/api/v1/me/exchange-offers';
      const terms = {
        targetId: listingId,
        offeredId,
        requestKey: randomUUID(),
        payer: 'proposer',
        amount: 1200.5,
        currency: 'USD',
      };
      const propose = (payload = terms, who = buyer) =>
        app.inject({ method: 'POST', url: endpoint, headers: who.headers, payload });
      const publicOffers = async () =>
        (await app.inject({ url: '/api/v1/listings/' + listingId + '/exchange-offers' })).json()
          .items;
      const close = (id: string, who: Actor) =>
        app.inject({ method: 'POST', url: endpoint + '/' + id + '/close', headers: who.headers });
      expect((await app.inject({ method: 'POST', url: endpoint, payload: terms })).statusCode).toBe(
        401,
      );
      expect(
        (
          await app.inject({
            method: 'POST',
            url: endpoint,
            payload: terms,
            headers: { cookie: buyer.headers.cookie },
          })
        ).statusCode,
      ).toBe(403);
      expect((await propose(terms, stranger)).statusCode).toBe(404);
      expect((await propose({ ...terms, targetId: offeredId })).statusCode).toBe(404);
      for (const invalid of [
        { payer: 'none', amount: 3 },
        { payer: 'seller', amount: 0 },
        { payer: 'proposer', amount: 1.123 },
      ])
        expect((await propose({ ...terms, ...invalid })).statusCode).toBe(400);
      expect((await propose()).statusCode).toBe(404);
      await db.prisma.listing.update({
        where: { id: listingId },
        data: { motorcycle: { terms: ['Возможен обмен'] }, source: 'viber' },
      });
      expect((await propose()).statusCode).toBe(404);
      await db.prisma.listing.update({ where: { id: listingId }, data: { source: null } });
      const [a, b] = await Promise.all([propose(), propose()]);
      expect(a.statusCode, a.body).toBe(200);
      expect(b.statusCode, b.body).toBe(200);
      expect(b.json().chatId).toBe(chat.id);
      expect((await propose({ ...terms, requestKey: randomUUID() })).statusCode).toBe(409);
      const [offer] = await publicOffers();
      expect(offer).toMatchObject({
        listingId: offeredId,
        payer: 'proposer',
        amount: 1200.5,
        currency: 'USD',
      });
      const mineUrl = "/api/v1/listings/" + listingId + "/exchange-offers?mine=true";
      expect((await app.inject({ url: mineUrl, headers: buyer.headers })).json().items).toEqual([offer]);
      expect((await app.inject({ url: mineUrl, headers: stranger.headers })).json().items).toEqual([]);
      const edit = { ...terms, requestKey: randomUUID(), editId: offer.id, amount: 3000 };
      await db.prisma.listing.update({ where: { id: listingId }, data: { motorcycle: { terms: [] } } });
      expect(await publicOffers()).toEqual([]);
      expect((await propose(edit)).statusCode).toBe(404);
      await db.prisma.listing.update({ where: { id: listingId }, data: { motorcycle: { terms: ['Возможен обмен'] } } });
      expect((await propose(edit, stranger)).statusCode).toBe(404);
      expect((await propose(edit)).statusCode).toBe(200);
      expect(await publicOffers()).toEqual([{ ...offer, amount: 3000 }]);
      expect(offer).not.toHaveProperty('chatId');
      expect((await inbox(seller)).json().items[0]).toMatchObject({
        unreadCount: 1,
        lastMessage: { exchangeState: 'active', exchange: { listingId: offeredId } },
      });
      const conversation = (who: Actor) =>
        app.inject({ url: endpoint + '/' + offer.id + '/conversation', headers: who.headers });
      expect((await conversation(stranger)).statusCode).toBe(404);
      expect((await conversation(seller)).json().chatId).toBe(chat.id);
      expect((await close(offer.id, stranger)).statusCode).toBe(404);
      expect((await close(offer.id, seller)).statusCode).toBe(200);
      expect(await publicOffers()).toEqual([]);
      expect((await history(buyer, chat.id)).json().items[0].exchangeState).toBe('declined');
      expect(
        (
          await propose({
            ...terms,
            payer: 'seller',
            amount: 500,
            currency: 'UAH',
            requestKey: randomUUID(),
          })
        ).statusCode,
      ).toBe(200);
      const [second] = await publicOffers();
      expect(second).toMatchObject({ payer: 'seller', amount: 500 });
      expect((await close(second.id, buyer)).statusCode).toBe(200);
      expect(
        (await history(seller, chat.id))
          .json()
          .items.find((m: { id: string }) => m.id === second.id).exchangeState,
      ).toBe('withdrawn');
      expect(
        (await propose({ ...terms, payer: 'none', amount: 0, requestKey: randomUUID() }))
          .statusCode,
      ).toBe(200);
      const [third] = await publicOffers();
      expect(third).toMatchObject({ payer: 'none', amount: 0 });
      await db.prisma.listing.update({ where: { id: offeredId }, data: { status: 'archived' } });
      expect(await publicOffers()).toEqual([]);
      expect((await propose({ ...terms, requestKey: randomUUID() })).statusCode).toBe(404);
      const eligible = await app.inject({
        url: '/api/v1/me/exchange-motorcycles',
        headers: buyer.headers,
      });
      expect(eligible.json().items).toEqual([]);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: path + '/' + chat.id + '/messages/' + third.id,
            headers: buyer.headers,
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (await history(buyer, chat.id)).json().items.find((m: { id: string }) => m.id === third.id)
          .exchange,
      ).toBeNull();
    });

    it('keeps reports private, enforces peer blocks and clears only the requesting side', async () => {
      const a = await actor('Chat controls A'),
        b = await actor('Chat controls B'),
        outsider = await actor('Chat controls C');
      const { id } = await db.prisma.listingChat.create({
        data: { buyerId: a.id, sellerId: b.id },
      });
      const act = (who: Actor, action: string, reason?: string) =>
        app.inject({
          method: 'POST',
          url: path + '/' + id + '/actions',
          headers: who.headers,
          payload: { action, reason },
        });
      expect((await send(a, id, 'Old message')).statusCode).toBe(200);
      for (const action of ['report', 'block', 'clear'])
        expect((await act(outsider, action, 'spam')).statusCode).toBe(404);
      expect((await act(b, 'report', '   ')).statusCode).toBe(400);
      expect((await act(b, 'report', 'Spam')).statusCode).toBe(200);
      expect(await db.prisma.chatReport.findFirst({ where: { chatId: id } })).toMatchObject({
        reporterId: b.id,
        peerId: a.id,
        reason: 'Spam',
      });
      expect((await act(b, 'block')).statusCode).toBe(200);
      expect((await send(a, id, 'Blocked')).statusCode).toBe(403);
      expect((await send(b, id, 'Blocked')).statusCode).toBe(403);
      expect((await history(b, id)).json().conversation.blockedByMe).toBe(true);
      expect((await act(b, 'clear')).statusCode).toBe(200);
      expect((await app.inject({ url: path, headers: b.headers })).json().items).toHaveLength(0);
      expect((await history(b, id)).json().items).toHaveLength(0);
      expect((await history(a, id)).json().items).toHaveLength(1);
      expect((await act(b, 'unblock')).statusCode).toBe(200);
      expect((await send(a, id, 'New message')).statusCode).toBe(200);
      expect((await history(b, id)).json().items.map((m: { text: string }) => m.text)).toEqual([
        'New message',
      ]);
      expect((await app.inject({ url: path, headers: b.headers })).json().items[0].id).toBe(id);
    });

    it('finds riders by public nickname without a map pin, expires presence and reuses a private chat', async () => {
      const sender = await actor('Каталог Первый');
      const target = await actor('Каталог Второй');
      const stranger = await actor('Каталог Третий');
      const lookup = (q = '') =>
        app.inject({
          url: path + '/riders' + (q ? '?q=' + encodeURIComponent(q) : ''),
          headers: sender.headers,
        });
      const contact = (who: Actor, id: string) =>
        app.inject({
          method: 'POST',
          url: path + '/biker',
          headers: who.headers,
          payload: { bikerId: id, source: 'directory' },
        });
      await db.prisma.user.update({
        where: { id: target.id },
        data: { email: 'private-test@example.test' },
      });
      expect((await app.inject({ url: path + '/riders' })).statusCode).toBe(401);
      expect((await lookup('private-test@')).json().items).toEqual([]);
      expect((await lookup('первый')).json().items).toEqual([]);
      expect((await lookup('ВТОРОЙ')).json().items).toEqual([
        { id: target.id, nickname: 'Каталог Второй', online: false, avatarUrl: null },
      ]);
      const pulse = () =>
        app.inject({ method: 'POST', url: path + '/presence', headers: target.headers });
      const lease = async () => {
        const session = await db.prisma.session.findFirstOrThrow({
          where: { userId: target.id },
          select: { onlineUntil: true },
        });
        return session.onlineUntil?.getTime();
      };
      const before = Date.now();
      expect((await pulse()).statusCode).toBe(200);
      const firstLease = await lease();
      expect(firstLease).toBeGreaterThanOrEqual(before + 300_000);
      expect(firstLease).toBeLessThanOrEqual(Date.now() + 300_000);
      await pulse();
      expect(await lease()).toBe(firstLease);
      expect((await lookup()).json().items).toContainEqual(
        expect.objectContaining({ id: target.id, online: true }),
      );
      const [a, b] = await Promise.all([contact(sender, target.id), contact(target, sender.id)]);
      expect(a.statusCode, a.body).toBe(200);
      expect(b.json().id).toBe(a.json().id);
      expect(a.json()).toMatchObject({ listing: null, onMap: false, otherUser: { online: true } });
      const id = a.json().id;
      expect((await send(sender, id, 'Привет')).statusCode).toBe(200);
      expect((await contact(sender, sender.id)).statusCode).toBe(409);
      expect((await history(stranger, id)).statusCode).toBe(404);
      await db.prisma.session.updateMany({
        where: { userId: target.id },
        data: { onlineUntil: new Date(Date.now() - 1000) },
      });
      expect((await history(sender, id)).json().conversation.otherUser.online).toBe(false);
      expect((await lookup()).json().items).not.toContainEqual(
        expect.objectContaining({ id: target.id }),
      );
      await db.prisma.user.update({ where: { id: target.id }, data: { allowMapMessages: false } });
      expect((await lookup('второй')).json().items).toContainEqual(
        expect.objectContaining({ id: target.id }),
      );
      expect(
        (
          await app.inject({
            url: path + '/riders?q=' + encodeURIComponent('второй'),
            headers: stranger.headers,
          })
        ).json().items,
      ).toEqual([]);
      expect((await contact(stranger, target.id)).statusCode).toBe(403);
      expect((await contact(sender, target.id)).json().id).toBe(id);
      expect((await send(sender, id, 'До встречи')).statusCode).toBe(200);
      await pulse();
      expect(
        (await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: target.headers }))
          .statusCode,
      ).toBeLessThan(300);
      expect((await history(sender, id)).json().conversation.otherUser.online).toBe(false);
    });

    it('accepts SOS only from the canonical production frontend behind the API proxy', async () => {
      const rider = await actor('Райдер');
      const canonical = 'https://www.lamoto.com.ua';
      const proxied = await buildApp({
        prisma: db.prisma, checkDatabase: db.check, logger: false,
        oauth: { origin: canonical, providers: {} },
      });
      const url = '/api/v1/me/map-presence/sos';
      const payload = { region: 'Киев и область', bikeType: '', lat: 50.45, lng: 30.52, consent: true, reason: 'engine' };
      try {
        const headers = { ...rider.headers, origin: canonical, host: 'moto-portal-ysud.vercel.app', 'sec-fetch-site': 'same-origin' };
        const sent = await proxied.inject({ method: 'PUT', url, headers, payload });
        expect(sent.statusCode, sent.body).toBe(200);
        expect(sent.json().presence.sos.reason).toBe('engine');
        for (const invalid of [
          { ...headers, origin: 'https://moto-portal.vercel.app' },
          { ...headers, origin: 'https://lamoto.com.ua' },
          { ...headers, origin: 'https://another-project.vercel.app' },
          { ...headers, origin: 'http://' + headers.host },
          { ...rider.headers, host: headers.host },
          { ...headers, 'sec-fetch-site': 'cross-site' },
          { ...headers, 'x-csrf-token': '' },
        ]) {
          expect((await proxied.inject({ method: 'PUT', url, headers: invalid, payload })).statusCode).toBe(403);
          expect((await proxied.inject({ method: 'DELETE', url, headers: invalid })).statusCode).toBe(403);
        }
        const removed = await proxied.inject({ method: 'DELETE', url, headers });
        expect(removed.statusCode).toBe(200);
        expect(removed.json().presence).toBeNull();
      } finally {
        await proxied.close();
      }
    });

    it('publishes rider SOS with consent, expires it and restores previous visibility on cancellation', async () => {
      const rider = await actor('SOS');
      const other = await actor('Сосед');
      const own = '/api/v1/me/map-presence';
      const url = own + '/sos';
      const fields = { region: 'Киев и область', bikeType: 'Honda', consent: true, lat: 50.45078, lng: 30.52208 };
      const signal = (reason: string) => app.inject({ method: 'PUT', url, headers: rider.headers, payload: { ...fields, reason } });
      const cancel = (who = rider) => app.inject({ method: 'DELETE', url, headers: who.headers });
      const markers = async (mode = 'online') => (await app.inject('/api/v1/map/bikers?riderId=' + rider.id + '&mode=' + mode)).json().items;
      const payload = { ...fields, reason: 'engine' };
      expect((await app.inject({ method: 'PUT', url, payload })).statusCode).toBe(401);
      expect((await app.inject({ method: 'PUT', url, payload, headers: { cookie: rider.headers.cookie } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PUT', url, payload: { ...payload, consent: false }, headers: rider.headers })).statusCode).toBe(400);
      expect((await signal('unknown')).statusCode).toBe(400);
      for (const reason of ['flat_tire', 'crash', 'engine', 'unwell']) {
        const sent = await signal(reason);
        expect(sent.statusCode, sent.body).toBe(200);
        expect(sent.json().presence).toMatchObject({ sosOnly: true, sos: { reason } });
        expect(await markers()).toMatchObject([{ lat: 50.45, lng: 30.52, sos: { reason } }]);
      }
      await cancel(other);
      const row = await db.prisma.mapPresence.findUniqueOrThrow({ where: { userId: rider.id } });
      expect(row.sosUntil!.getTime() - row.seenAt.getTime()).toBe(120 * 60_000);
      const elapsed = 90 * 60_000;
      await db.prisma.mapPresence.update({
        where: { userId: rider.id },
        data: {
          seenAt: new Date(row.seenAt.getTime() - elapsed),
          sosUntil: new Date(row.sosUntil!.getTime() - elapsed),
        },
      });
      expect(await markers()).toMatchObject([{ isOnline: false, sos: { reason: 'unwell' } }]);
      await db.prisma.mapPresence.update({where:{userId:rider.id},data:{sosUntil:new Date(Date.now()-1000)}});
      expect(await markers('all')).toEqual([]);
      expect((await app.inject({url:own,headers:rider.headers})).json().presence).toBeNull();
      await signal('engine');
      expect((await cancel()).json().presence).toBeNull();
      expect(await markers('all')).toEqual([]);
      await app.inject({method:'POST',url:own,headers:rider.headers,payload:{...fields,kmToday:0}});
      expect((await signal('crash')).json().presence.sosOnly).toBe(false);
      expect((await cancel()).json().presence.sos).toBeNull();
      expect(await markers()).toMatchObject([{sos:null}]);
      await signal('engine');
      await app.inject({method:'DELETE',url:own,headers:rider.headers});
      expect(await markers()).toEqual([]);
    });

    it('publishes approximate positions, filters activity and bounds, revokes updates and keeps the direct chat private', async () => {
      const rider = await actor('Байкер'),
        other = await actor('Собеседник'),
        third = await actor('Посторонний');
      const own = '/api/v1/me/map-presence';
      const fields = {
        consent: true,
        region: 'Киев и область',
        lat: 50.45078,
        lng: 30.52208,
        bikeType: 'Эндуро',
        kmToday: 82,
      };
      const share = (who: Actor) =>
        app.inject({ method: 'POST', url: own, headers: who.headers, payload: fields });
      const markers = async (q = '') =>
        (await app.inject({ url: '/api/v1/map/bikers?' + q })).json().items as {
          id: string;
          isOnline: boolean;
        }[];
      const visible = async (q = '') => (await markers(q)).find((b) => b.id === rider.id);
      const direct = (who: Actor, bikerId: string) =>
        app.inject({
          method: 'POST',
          url: path + '/biker',
          headers: who.headers,
          payload: { bikerId },
        });
      expect(await visible()).toBeUndefined();
      expect((await app.inject({ method: 'POST', url: own, payload: fields })).statusCode).toBe(
        401,
      );
      expect(
        (
          await app.inject({
            method: 'POST',
            url: own,
            headers: rider.headers,
            payload: { ...fields, consent: false },
          })
        ).statusCode,
      ).toBe(400);
      const shared = await share(rider);
      expect(shared.statusCode, shared.body).toBe(200);
      const patch = () =>
        app.inject({
          method: 'PATCH',
          url: own,
          headers: rider.headers,
          payload: { lat: 50.45, lng: 30.52, version: shared.json().version },
        });
      expect((await patch()).statusCode).toBe(204);
      const inKyiv = new URLSearchParams({
        region: fields.region,
        west: '30',
        east: '31',
        south: '50',
        north: '51',
      }).toString();
      expect(await visible(inKyiv)).toMatchObject({
        lat: 50.45,
        lng: 30.52,
        kmToday: 82,
        bikeType: 'Эндуро',
        isOnline: true,
      });
      expect(await visible()).not.toHaveProperty('version');
      expect(await visible('west=20&east=21&south=40&north=41')).toBeUndefined();
      expect(
        await visible(new URLSearchParams({ region: 'Львов и область' }).toString()),
      ).toBeUndefined();
      await db.prisma.mapPresence.update({
        where: { userId: rider.id },
        data: { seenAt: new Date(Date.now() - 3 * 60000) },
      });
      expect(await visible()).toMatchObject({ isOnline: true });
      await db.prisma.mapPresence.update({
        where: { userId: rider.id },
        data: { seenAt: new Date(Date.now() - 4 * 60000 - 1), kmDay: '2000-01-01' },
      });
      expect(await visible()).toBeUndefined();
      expect(await visible('mode=all')).toMatchObject({ kmToday: 0, isOnline: false });
      await share(other);
      const targetQuery = new URLSearchParams({ mode: 'all', riderId: rider.id }).toString();
      expect(await markers(targetQuery)).toEqual([
        expect.objectContaining({ id: rider.id, isOnline: false, lat: 50.45, lng: 30.52 }),
      ]);
      const [a, b] = await Promise.all([direct(other, rider.id), direct(rider, other.id)]);
      expect(a.statusCode, a.body).toBe(200);
      expect(b.json().id).toBe(a.json().id);
      expect(a.json().listing).toBeNull();
      const id = a.json().id;
      expect((await send(other, id, 'Привет!')).statusCode).toBe(200);
      expect((await history(third, id)).statusCode).toBe(404);
      await db.prisma.mapPresence.update({
        where: { userId: rider.id },
        data: { seenAt: new Date(Date.now() - 25 * 3600000) },
      });
      expect(await visible('mode=all')).toBeUndefined();
      expect(await markers(targetQuery)).toEqual([]);
      expect((await patch()).statusCode).toBe(409);
      const fresh = await share(rider);
      expect(
        (await app.inject({ method: 'DELETE', url: own, headers: rider.headers })).statusCode,
      ).toBe(204);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: own,
            headers: rider.headers,
            payload: { lat: 50, lng: 30, version: fresh.json().version },
          })
        ).statusCode,
      ).toBe(409);
      expect(await markers(targetQuery)).toEqual([]);
      expect((await direct(third, rider.id)).statusCode).toBe(404);
      expect(await visible('mode=all')).toBeUndefined();
      expect((await history(rider, id)).json().items[0].text).toBe('Привет!');
    });
    it('respects the recipient’s persistent map permission while preserving history and listing messages', async () => {
      const { buyer, seller, chat } = await setup();
      const third = await actor('Другой байкер');
      const setPermission = (allowMapMessages: boolean) =>
        app.inject({
          method: 'PATCH',
          url: '/api/v1/me',
          headers: seller.headers,
          payload: { allowMapMessages },
        });
      const direct = (who: Actor) =>
        app.inject({
          method: 'POST',
          url: path + '/biker',
          headers: who.headers,
          payload: { bikerId: seller.id },
        });
      const share = () =>
        app.inject({
          method: 'POST',
          url: '/api/v1/me/map-presence',
          headers: seller.headers,
          payload: {
            consent: true,
            region: 'Киев и область',
            bikeType: '',
            kmToday: 0,
            lat: 50,
            lng: 30,
          },
        });
      const marker = async (viewer?: Actor) =>
        (
          await app.inject({
            url: '/api/v1/map/bikers?riderId=' + seller.id,
            headers: viewer?.headers,
          })
        ).json().items[0];
      expect((await share()).statusCode).toBe(200);
      expect((await marker()).allowMapMessages).toBe(true);
      const id = (await direct(buyer)).json().id;
      expect((await send(buyer, id, 'До отключения')).statusCode).toBe(200);
      const emptyId = (await direct(third)).json().id;
      expect((await setPermission(false)).json().user.allowMapMessages).toBe(false);
      expect((await marker()).allowMapMessages).toBe(false);
      expect((await direct(third)).statusCode).toBe(403);
      expect((await direct(buyer)).json().id).toBe(id);
      expect((await marker(buyer)).allowMapMessages).toBe(true);
      expect((await marker(third)).allowMapMessages).toBe(false);
      expect((await send(third, emptyId, 'Первое сообщение')).statusCode).toBe(403);
      expect((await history(third, emptyId)).json().conversation.canSendMessages).toBe(false);
      expect((await send(buyer, id, 'После отключения')).statusCode).toBe(200);
      const saved = (await history(buyer, id)).json();
      expect(saved.conversation.canSendMessages).toBe(true);
      expect(saved.items).toMatchObject([{ text: 'До отключения' }, { text: 'После отключения' }]);
      expect((await send(seller, id, 'Исходящее')).statusCode).toBe(200);
      expect((await send(buyer, chat.id, 'По объявлению')).statusCode).toBe(200);
      await app.inject({
        method: 'DELETE',
        url: '/api/v1/me/map-presence',
        headers: seller.headers,
      });
      await share();
      expect((await marker()).allowMapMessages).toBe(false);
      expect((await setPermission(true)).statusCode).toBe(200);
      expect((await send(third, emptyId, 'Привет')).statusCode).toBe(200);
      expect((await direct(buyer)).json().id).toBe(id);
      expect((await send(buyer, id, 'Снова включено')).statusCode).toBe(200);
    });
    it('pages listing and map inboxes independently for the same participants', async () => {
      const { buyer, seller, chat } = await setup();
      const secondListing = (await open(buyer, await listing(seller))).json();
      const direct = await db.prisma.listingChat.create({
        data: { buyerId: buyer.id, sellerId: seller.id },
      });
      expect((await inbox(seller, '?kind=map')).json().items).toEqual([]);
      await send(buyer, direct.id, 'Привет с карты');
      expect((await inbox(seller, '?kind=map')).json().items).toMatchObject([{ id: direct.id }]);
      const map = (await inbox(buyer, '?kind=map&limit=1')).json();
      expect(map).toMatchObject({ items: [{ id: direct.id }], nextCursor: null });
      const first = (await inbox(buyer, '?kind=listing&limit=1')).json();
      expect(first.nextCursor).toBeTruthy();
      const second = (
        await inbox(buyer, '?kind=listing&limit=1&cursor=' + first.nextCursor)
      ).json();
      expect([first.items[0].id, second.items[0].id].sort()).toEqual(
        [chat.id, secondListing.id].sort(),
      );
      expect(second.nextCursor).toBeNull();
      expect((await inbox(buyer)).json().items).toHaveLength(3);
    });
    it('takes the recipient from the listing, deduplicates opening and waits for the first message', async () => {
      const { buyer, seller, listingId, chat } = await setup();
      expect(chat).toMatchObject({
        otherUser: { id: seller.id, nickname: 'Продавец' },
        listing: { id: listingId, imageUrl: '/bike.jpg', status: 'published' },
        lastMessage: null,
      });
      expect(chat.otherUser).not.toHaveProperty('email');
      const newListing = await listing(seller);
      const concurrent = await Promise.all([open(buyer, newListing), open(buyer, newListing)]);
      expect(new Set(concurrent.map((r) => r.json().id)).size).toBe(1);
      expect((await open(seller, listingId)).json().code).toBe('OWN_LISTING');
      expect((await open(buyer, 'missing')).statusCode).toBe(404);
      expect((await inbox(seller)).json().items).toEqual([]);
      expect((await history(seller, chat.id)).statusCode).toBe(404);
      const first = (await inbox(buyer, '?limit=1')).json();
      const second = (await inbox(buyer, '?limit=1&cursor=' + first.nextCursor)).json();
      expect(second.items).toHaveLength(1);
      expect(second.items[0].id).not.toBe(first.items[0].id);
      expect(second.nextCursor).toBeNull();
      const sent = await send(buyer, chat.id, '  Какой пробег?  ');
      expect(sent.statusCode, sent.body).toBe(200);
      expect(sent.json()).toMatchObject({ sequence: 1, text: 'Какой пробег?', senderId: buyer.id });
      const threads = await inbox(seller);
      expect(threads.headers['cache-control']).toContain('no-store');
      expect(threads.json().items).toMatchObject([
        { id: chat.id, otherUser: { id: buyer.id }, lastMessage: sent.json() },
      ]);
      expect((await send(seller, chat.id, '21 000 км')).json().sequence).toBe(2);
      await db.prisma.listing.update({ where: { id: listingId }, data: { status: 'archived' } });
      const saved = (await history(buyer, chat.id)).json();
      expect(saved.conversation.listing).toMatchObject({ id: listingId, status: 'archived' });
      expect(saved.items.map((r: { text: string }) => r.text)).toEqual([
        'Какой пробег?',
        '21 000 км',
      ]);
      expect((await open(buyer, listingId)).json().id).toBe(chat.id);
      expect((await open(await actor('Новый покупатель'), listingId)).statusCode).toBe(404);
    });
    it('republishes the same listing and preserves a working chat after owner removal', async () => {
      const { buyer, seller, listingId, chat } = await setup();
      const url = '/api/v1/me/listings/' + listingId;
      const change = (version: number, status: string) =>
        app.inject({
          method: 'PATCH',
          url,
          headers: seller.headers,
          payload: { version, status },
        });
      const remove = (who: Actor, version: number) =>
        app.inject({
          method: 'DELETE',
          url,
          headers: who.headers,
          payload: { version },
        });
      await send(buyer, chat.id, 'В продаже?');
      expect((await change(0, 'archived')).statusCode).toBe(200);
      expect((await change(1, 'published')).json()).toMatchObject({
        id: listingId,
        status: 'published',
        version: 2,
      });
      expect((await app.inject('/api/v1/listings/' + listingId)).statusCode).toBe(200);
      expect((await open(buyer, listingId)).json().id).toBe(chat.id);
      expect((await change(2, 'sold')).statusCode).toBe(200);
      expect((await change(3, 'published')).statusCode).toBe(200);
      expect((await remove(buyer, 4)).statusCode).toBe(404);
      expect((await remove(seller, 2)).statusCode).toBe(409);
      expect((await remove(seller, 4)).statusCode).toBe(204);
      expect((await remove(seller, 4)).statusCode).toBe(204);
      expect((await change(5, 'published')).statusCode).toBe(404);
      expect(
        (await app.inject({ url: '/api/v1/me/listings', headers: seller.headers })).json(),
      ).toMatchObject({ items: [], total: 0 });
      expect((await app.inject('/api/v1/listings/' + listingId)).statusCode).toBe(404);
      expect((await open(await actor('Новый покупатель'), listingId)).statusCode).toBe(404);
      expect((await inbox(seller)).json().items).toMatchObject([{ id: chat.id }]);
      expect((await send(seller, chat.id, 'Уже продано')).statusCode).toBe(200);
      expect((await history(buyer, chat.id)).json().items).toMatchObject([
        { text: 'В продаже?' },
        { text: 'Уже продано' },
      ]);
    });
    it('counts incoming messages across chats and keeps each read position monotonic and private', async () => {
      const { buyer, seller, chat } = await setup();
      const secondBuyer = await actor('Другой покупатель');
      const secondChat = (await open(secondBuyer, await listing(seller))).json();
      const count = async (who: Actor) =>
        (await app.inject({ url: path + '/unread', headers: who.headers })).json().count;
      const mark = (who: Actor, sequence: number) =>
        app.inject({
          method: 'POST',
          url: path + '/' + chat.id + '/read',
          headers: who.headers,
          payload: { sequence },
        });
      await send(buyer, chat.id, 'Первое');
      await send(seller, chat.id, 'Ответ');
      await send(buyer, chat.id, 'Второе');
      await send(secondBuyer, secondChat.id, 'Вопрос');
      expect(await count(seller)).toBe(3);
      expect(await count(buyer)).toBe(1);
      expect((await mark(secondBuyer, 3)).statusCode).toBe(404);
      expect((await mark(seller, 1)).statusCode).toBe(200);
      expect(await count(seller)).toBe(2);
      await mark(seller, 3);
      await mark(seller, 1);
      expect(await count(seller)).toBe(1);
      expect(await count(buyer)).toBe(1);
    });
    it('locates unread messages by category and conversation across inbox pages', async () => {
      const { buyer, seller, chat } = await setup();
      const second = (await open(buyer, await listing(seller))).json();
      const direct = (
        await app.inject({
          method: 'POST',
          url: path + '/biker',
          headers: seller.headers,
          payload: { bikerId: buyer.id, source: 'directory' },
        })
      ).json();
      await send(buyer, chat.id, 'По объявлению');
      await send(seller, chat.id, 'Ответ');
      await send(buyer, second.id, 'О втором объявлении');
      await send(buyer, direct.id, 'Привет');
      await send(buyer, direct.id, 'Ещё сообщение');
      const first = (await inbox(seller, '?kind=listing&limit=1')).json();
      expect(first).toMatchObject({ unread: { listing: 2, map: 2 }, items: [{ unreadCount: 1 }] });
      const next = (await inbox(seller, '?kind=listing&limit=1&cursor=' + first.nextCursor)).json();
      expect(next).toMatchObject({ unread: first.unread, items: [{ unreadCount: 1 }] });
      expect(next.items[0].id).not.toBe(first.items[0].id);
      expect((await inbox(seller, '?kind=map')).json().items).toMatchObject([
        { id: direct.id, unreadCount: 2 },
      ]);
      await app.inject({
        method: 'POST',
        url: path + '/' + direct.id + '/read',
        headers: seller.headers,
        payload: { sequence: 2 },
      });
      expect((await inbox(seller, '?kind=map')).json()).toMatchObject({
        unread: { listing: 2, map: 0 },
        items: [{ id: direct.id, unreadCount: 0 }],
      });
      expect((await inbox(buyer)).json().unread).toEqual({ listing: 1, map: 0 });
      // A newer but already read direct chat sorts below both unread listing chats.
      const ranked = (await inbox(seller, '?limit=2')).json();
      expect(ranked.items).toMatchObject([{ id: second.id }, { id: chat.id }]);
      const tail = (await inbox(seller, '?limit=2&cursor=' + ranked.nextCursor)).json();
      expect(tail).toMatchObject({ items: [{ id: direct.id }], nextCursor: null });
      await send(buyer, direct.id, 'Новое личное');
      expect((await inbox(seller)).json().items[0]).toMatchObject({
        id: direct.id,
        unreadCount: 1,
      });
    });
    it('synchronizes edits and deletions by revision and restricts changes to the author', async () => {
      const { buyer, seller, chat } = await setup();
      const other = await actor('Другой');
      const original = (await send(buyer, chat.id, 'Первоначальный текст')).json();
      const second = (await send(seller, chat.id, 'Ответ')).json();
      const url = path + '/' + chat.id + '/messages/' + original.id;
      const edit = (who: Actor, text: string, revision = original.revision) =>
        app.inject({ method: 'PATCH', url, headers: who.headers, payload: { text, revision } });
      const remove = (who: Actor) => app.inject({ method: 'DELETE', url, headers: who.headers });
      expect((await edit(seller, 'Подмена')).statusCode).toBe(404);
      expect((await remove(other)).statusCode).toBe(404);
      expect(
        (await app.inject({ method: 'DELETE', url, headers: { cookie: buyer.headers.cookie } }))
          .statusCode,
      ).toBe(403);
      const changed = await edit(buyer, 'Исправлено');
      expect(changed.statusCode, changed.body).toBe(200);
      expect(changed.json()).toMatchObject({
        text: 'Исправлено',
        sequence: 1,
        revision: 3,
        createdAt: original.createdAt,
      });
      expect(changed.json().editedAt).toBeTruthy();
      expect((await edit(buyer, 'Старая версия')).statusCode).toBe(409);
      const delta = (await history(seller, chat.id, '?since=' + second.revision)).json();
      expect(delta.items).toEqual([changed.json()]);
      expect(delta.conversation).toMatchObject({
        updatedAt: second.createdAt,
        lastMessage: second,
      });
      expect((await inbox(seller)).json().items[0].unreadCount).toBe(1);
      const deleted = (await remove(buyer)).json();
      expect(deleted).toMatchObject({ text: 'Сообщение удалено', revision: 4, sequence: 1 });
      expect(deleted.deletedAt).toBeTruthy();
      expect((await remove(buyer)).json()).toEqual(deleted);
      expect((await edit(buyer, 'Вернуть', deleted.revision)).statusCode).toBe(409);
      expect((await send(buyer, chat.id, original.text, original.clientMessageId)).json()).toEqual(
        deleted,
      );
      const page = (await history(seller, chat.id, '?since=0&limit=1')).json();
      expect(page.items).toEqual([second]);
      expect(page.nextCursor).toBeTruthy();
      expect((await history(seller, chat.id, '?since=' + second.revision)).json().items).toEqual([
        deleted,
      ]);
      expect(
        (await app.inject({ url: path + '/unread', headers: seller.headers })).json().count,
      ).toBe(0);
    });
    it('restricts access to the two participants and requires CSRF for mutations', async () => {
      const { buyer, seller, listingId, chat } = await setup();
      const third = await actor('Третий пользователь');
      await send(buyer, chat.id, 'Личное сообщение');
      expect((await inbox(third)).json().items).toEqual([]);
      expect((await history(third, chat.id)).statusCode).toBe(404);
      expect((await send(third, chat.id, 'test')).statusCode).toBe(404);
      expect((await app.inject(path)).statusCode).toBe(401);
      const url = path + '/' + chat.id + '/messages';
      const payload = { clientMessageId: randomUUID(), text: 'Ответ' };
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload,
            headers: { cookie: seller.headers.cookie },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload,
            headers: { ...seller.headers, origin: 'https://foreign.example' },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: path,
            payload: { listingId, sellerId: third.id },
            headers: buyer.headers,
          })
        ).statusCode,
      ).toBe(400);
      expect((await send(buyer, chat.id, '   ')).statusCode).toBe(400);
      expect((await history(buyer, chat.id)).json().items).toHaveLength(1);
    });
    it('orders concurrent messages and paginates history and live updates without gaps', async () => {
      const { buyer, seller, chat } = await setup();
      const key = randomUUID();
      const replay = await Promise.all([
        send(buyer, chat.id, 'Старт', key),
        send(buyer, chat.id, 'Старт', key),
      ]);
      expect(replay[0].json()).toEqual(replay[1].json());
      expect((await send(buyer, chat.id, 'Другой текст', key)).json().code).toBe(
        'MESSAGE_ID_REUSED',
      );
      const responses = await Promise.all([
        send(seller, chat.id, 'Один'),
        send(buyer, chat.id, 'Два'),
        send(seller, chat.id, 'Три'),
      ]);
      expect(responses.every((r) => r.statusCode === 200)).toBe(true);
      const values = (r: { sequence: number }[]) => r.map((m) => m.sequence);
      const last = (await history(buyer, chat.id, '?limit=2')).json();
      expect(values(last.items)).toEqual([3, 4]);
      const first = (await history(buyer, chat.id, '?limit=2&cursor=' + last.nextCursor)).json();
      expect(values(first.items)).toEqual([1, 2]);
      expect(first.nextCursor).toBeNull();
      const live = (await history(seller, chat.id, '?limit=2&after=' + first.items[0].id)).json();
      expect(values(live.items)).toEqual([2, 3]);
      expect(live.nextCursor).toBe(last.items[0].id);
      const tail = (await history(seller, chat.id, '?after=' + live.nextCursor)).json();
      expect(values(tail.items)).toEqual([4]);
      expect(tail.nextCursor).toBeNull();
      const other = (await open(buyer, await listing(seller))).json();
      expect((await history(buyer, other.id, '?cursor=' + last.nextCursor)).statusCode).toBe(400);
    });
    it('limits concurrent sends across conversations and accepts retries at the limit', async () => {
      const { buyer, seller, chat } = await setup();
      const other = (await open(buyer, await listing(seller))).json();
      const messages = Array.from({ length: 19 }, (_, i) => ({
        text: 'Тест',
        sequence: i + 1,
        chatId: chat.id,
        senderId: buyer.id,
        clientMessageId: randomUUID(),
      }));
      await db.prisma.$transaction([
        db.prisma.chatMessage.createMany({ data: messages }),
        db.prisma.listingChat.update({ where: { id: chat.id }, data: { messageCount: 19 } }),
      ]);
      const simultaneous = await Promise.all([
        send(buyer, chat.id, 'Следующее'),
        send(buyer, other.id, 'Другое'),
      ]);
      expect(simultaneous.map((r) => r.statusCode).sort()).toEqual([200, 429]);
      expect(simultaneous.find((r) => r.statusCode === 429)?.headers['retry-after']).toBe('60');
      expect(
        (await send(buyer, chat.id, 'Тест', messages[0].clientMessageId)).json().sequence,
      ).toBe(1);
    });
  },
);
