import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import type { WebSocket } from 'ws';
import { expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'delivers committed changes across API instances to chat participants and revokes logged-out sockets',
  async () => {
    const url = process.env.TEST_DATABASE_URL!;
    vi.stubEnv('CHAT_LISTEN_DATABASE_URL', url);
    vi.stubEnv('CHAT_WS_SECRET', randomBytes(32).toString('hex'));
    const db = new PrismaClient({ datasourceUrl: url });
    const apps: FastifyInstance[] = [];
    const users: string[] = [];
    const sockets: WebSocket[] = [];
    const path = '/api/v1/me/chat-live';
    const origin = 'http://localhost:5173';
    async function actor() {
      const token = randomBytes(32).toString('hex');
      const id = createHash('sha256').update(token).digest('hex');
      const user = await db.user.create({
        data: {
          nickname: 'Live test',
          sessions: {
            create: { id, provider: 'google', expiresAt: new Date(Date.now() + 300000) },
          },
        },
      });
      users.push(user.id);
      return {
        user: user.id,
        headers: {
          cookie: 'la_moto_account=' + token,
          'x-csrf-token': createHash('sha256')
            .update('csrf:' + token)
            .digest('hex'),
        },
      };
    }
    async function connect(account: Awaited<ReturnType<typeof actor>>, server: FastifyInstance) {
      const response = await apps[0].inject({
        method: 'POST',
        url: path + '/ticket',
        headers: account.headers,
      });
      expect(response.statusCode).toBe(200);
      const socket = await server.injectWS(path, { headers: { origin } });
      sockets.push(socket);
      const ready = once(socket, 'message');
      socket.send(response.json().ticket);
      expect(JSON.parse(String((await ready)[0]))).toEqual({
        ready: account.user,
        communityLive: true,
      });
      return socket;
    }
    try {
      for (let i = 0; i < 2; i++)
        apps.push(await buildApp({ logger: false, prisma: db, checkDatabase: async () => {} }));
      await Promise.all(apps.map((app) => app.ready()));
      const a = await actor(),
        b = await actor(),
        outsider = await actor();
      expect((await apps[0].inject({ method: 'POST', url: path + '/ticket' })).statusCode).toBe(
        401,
      );
      await expect(
        apps[1].injectWS(path, { headers: { origin: 'https://elsewhere.example' } }),
      ).rejects.toThrow('403');
      const chat = await db.listingChat.create({ data: { buyerId: a.user, sellerId: b.user } });
      const receiver = await connect(b, apps[1]),
        sender = await connect(a, apps[0]),
        other = await connect(outsider, apps[1]);
      const unrelated = vi.fn();
      other.on('message', unrelated);
      const received = Promise.all([once(sender, 'message'), once(receiver, 'message')]);
      const send = await apps[0].inject({
        method: 'POST',
        url: '/api/v1/me/conversations/' + chat.id + '/messages',
        headers: a.headers,
        payload: { clientMessageId: crypto.randomUUID(), text: 'hello' },
      });
      expect(send.statusCode, send.body).toBe(200);
      for (const [data] of await received)
        expect(JSON.parse(String(data))).toEqual({ chatId: chat.id, kind: 'change' });
      const read = once(receiver, 'message');
      await apps[0].inject({
        method: 'POST',
        url: '/api/v1/me/conversations/' + chat.id + '/read',
        headers: b.headers,
        payload: { sequence: 1 },
      });
      expect(JSON.parse(String((await read)[0]))).toEqual({ chatId: chat.id, kind: 'read' });
      const joined = once(receiver, 'message');
      receiver.send('community:join');
      expect(JSON.parse(String((await joined)[0]))).toEqual({ community: 'subscribed' });
      const roomEvent = once(receiver, 'message');
      const roomPost = await apps[0].inject({
        method: 'POST',
        url: '/api/v1/community/general/messages',
        headers: a.headers,
        payload: { clientMessageId: crypto.randomUUID(), text: 'community hello' },
      });
      expect(roomPost.statusCode, roomPost.body).toBe(200);
      expect(JSON.parse(String((await roomEvent)[0]))).toEqual({
        community: 'changed',
        message: roomPost.json(),
      });
      const refreshHint = once(receiver, 'message');
      const longPost = await apps[0].inject({
        method: 'POST',
        url: '/api/v1/community/general/messages',
        headers: a.headers,
        payload: { clientMessageId: crypto.randomUUID(), text: '🏍'.repeat(1980) },
      });
      expect(longPost.statusCode, longPost.body).toBe(200);
      expect(JSON.parse(String((await refreshHint)[0]))).toEqual({ community: 'changed' });
      const closed = once(receiver, 'close');
      await apps[0].inject({ method: 'POST', url: '/api/v1/auth/logout', headers: b.headers });
      await closed;
      expect(unrelated).not.toHaveBeenCalled();
    } finally {
      for (const socket of sockets) socket.terminate();
      await Promise.all(apps.map((app) => app.close()));
      await db.listingChat.deleteMany({ where: { buyerId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
      await db.$disconnect();
      vi.unstubAllEnvs();
    }
  },
  15000,
);
