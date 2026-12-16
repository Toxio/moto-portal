import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { WebSocket } from 'ws';
import { it, vi, expect } from 'vitest';
import { buildApp } from '../src/app.js';

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'streams only committed public map changes inside each guest viewport',
  async () => {
    const url = process.env.TEST_DATABASE_URL!;
    vi.stubEnv('CHAT_LISTEN_DATABASE_URL', url);
    const db = new PrismaClient({ datasourceUrl: url });
    const app = await buildApp({ logger: false, prisma: db, checkDatabase: async () => {} });
    const sockets: WebSocket[] = [];
    const user = await db.user.create({ data: { nickname: 'Map live integration' } });
    const id = user.id;
    const path = '/api/v1/map/live';
    const origin = 'http://localhost:5173';
    async function connect(query: string) {
      let ready: Promise<unknown> | undefined;
      const socket = await app.injectWS(
        path + '?' + query,
        { headers: { origin } },
        {
          onInit: (ws) => {
            ready = next(ws);
          },
        },
      );
      sockets.push(socket);
      expect(await ready).toEqual({ kind: 'ready' });
      return socket;
    }
    async function next(socket: WebSocket) {
      return JSON.parse(
        String((await once(socket, 'message', { signal: AbortSignal.timeout(3000) }))[0]),
      );
    }
    try {
      await app.ready();
      await expect(
        app.injectWS(path, { headers: { origin: 'https://elsewhere.example' } }),
      ).rejects.toThrow('403');
      const west = await connect('west=0&east=25&south=40&north=55');
      const east = await connect('west=26&east=40&south=40&north=55');
      const unrelated = await connect('riderId=other');
      const unexpected = vi.fn();
      unrelated.on('message', unexpected);
      const created = next(west);
      await db.mapPresence.create({
        data: {
          userId: id,
          version: randomUUID(),
          region: 'Киев и область',
          lat: 50,
          lng: 20,
          bikeType: '',
          km: 0,
          kmDay: '',
          seenAt: new Date(),
        },
      });
      expect(await created).toEqual({ kind: 'refresh', id });
      const left = next(west),
        arrived = next(east);
      await db.mapPresence.update({ where: { userId: id }, data: { lng: 30, seenAt: new Date() } });
      expect(await left).toEqual({ kind: 'remove', id });
      expect(await arrived).toEqual({
        kind: 'position',
        id,
        lat: 50,
        lng: 30,
        seenAt: expect.any(String),
      });
      const events: unknown[] = [];
      east.on('message', (data) => events.push(JSON.parse(String(data))));
      await expect(
        db.$transaction(async (tx) => {
          await tx.mapPresence.update({ where: { userId: id }, data: { lng: 31 } });
          throw new Error('rollback');
        }),
      ).rejects.toThrow('rollback');
      const profile = next(east);
      await db.user.update({ where: { id }, data: { nickname: 'Renamed rider' } });
      expect(await profile).toEqual({ kind: 'refresh', id });
      const sos = next(east);
      await db.mapPresence.update({
        where: { userId: id },
        data: { sosReason: 'engine', sosUntil: new Date(Date.now() + 3600000) },
      });
      expect(await sos).toEqual({ kind: 'refresh', id });
      const removed = next(east);
      await db.mapPresence.delete({ where: { userId: id } });
      expect(await removed).toEqual({ kind: 'remove', id });
      expect(events).toHaveLength(3);
      expect(unexpected).not.toHaveBeenCalled();
    } finally {
      for (const socket of sockets) socket.terminate();
      await app.close();
      await db.user.delete({ where: { id } });
      await db.$disconnect();
      vi.unstubAllEnvs();
    }
  },
  15000,
);
