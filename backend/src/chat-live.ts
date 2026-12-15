import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import type { WebSocket } from 'ws';
import { Client } from 'pg';
import { jwtVerify, SignJWT } from 'jose';
import type { PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';
import { isLoopback } from './config.js';

const path = '/api/v1/me/chat-live';
type Peer = { session: string; expires: number; ready: boolean };
const audience = 'la-moto-chat-live';

export async function registerChatLive(app: FastifyInstance, db: PrismaClient, origin: string) {
  const local = process.env.NODE_ENV !== 'production';
  const secret = process.env.CHAT_WS_SECRET;
  const key = secret && secret.length >= 32 ? Buffer.from(secret) : local ? randomBytes(32) : null;
  const defaultUrl = process.env.DATABASE_URL;
  // The Prisma Postgres integration provides a direct endpoint and a separate pooler.
  const directPrisma =
    defaultUrl && URL.canParse(defaultUrl) && new URL(defaultUrl).hostname === 'db.prisma.io';
  const database =
    process.env.CHAT_LISTEN_DATABASE_URL || (local || directPrisma ? defaultUrl : undefined);
  const endpoint = (process.env.CHAT_WS_ORIGIN || '') + path;
  const users = new Map<string, Map<WebSocket, Peer>>();
  let listener: Client | undefined;
  let listening: Promise<void> | undefined;
  function stopListener() {
    const client = listener;
    listener = undefined;
    listening = undefined;
    void client?.end().catch(() => {});
  }

  function listen() {
    if (listening) return listening;
    const client = new Client({
      connectionString: database,
      connectionTimeoutMillis: 5000,
      keepAlive: true,
    });
    listener = client;
    const lost = () => {
      if (listener !== client) return;
      stopListener();
      for (const peers of users.values()) for (const socket of peers.keys()) socket.terminate();
    };
    client.on('error', lost);
    client.on('end', lost);
    client.on('notification', ({ payload }) => {
      if (!payload || listener !== client) return;
      let event;
      try {
        event = JSON.parse(payload);
      } catch {
        return;
      }
      if (!Array.isArray(event?.users)) return;
      for (const user of event.users) {
        const peers = users.get(user);
        if (!peers) continue;
        for (const [socket, peer] of peers) {
          if (peer.session === event.revoked || peer.expires <= Date.now()) socket.terminate();
          else if (
            peer.ready &&
            socket.readyState === socket.OPEN &&
            typeof event.chatId === 'string'
          ) {
            socket.send(JSON.stringify({ chatId: event.chatId, kind: event.kind }));
          }
        }
      }
    });
    listening = client.connect().then(async () => {
      await client.query('LISTEN la_moto_chat_live');
    });
    return listening;
  }

  await app.register(websocket, { options: { maxPayload: 2048, perMessageDeflate: false } });
  app.post(
    path + '/ticket',
    {
      schema: {
        operationId: 'issueChatLiveTicket',
        response: {
          200: {
            type: 'object',
            required: ['ticket', 'endpoint'],
            properties: {
              ticket: { type: 'string' },
              endpoint: { type: 'string' },
            },
          },
          401: { $ref: 'ApiError#' },
          403: { $ref: 'ApiError#' },
          503: { $ref: 'ApiError#' },
        },
      },
    },
    async (request) => {
      if (!key || !database)
        throw new DraftError(503, 'LIVE_UNAVAILABLE', 'Live updates unavailable');
      const session = await requireSession(db, request);
      const ticket = await new SignJWT({ user: session.userId })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(session.id)
        .setAudience(audience)
        .setExpirationTime('30s')
        .sign(key);
      return { ticket, endpoint };
    },
  );

  app.get(
    path,
    {
      websocket: true,
      schema: { hide: true },
      preValidation: async (request) => {
        const source = request.headers.origin;
        const localOrigin =
          local &&
          source &&
          URL.canParse(source) &&
          isLoopback(new URL(source).hostname) &&
          isLoopback(request.hostname);
        if (!source || (source !== origin && !localOrigin))
          throw new DraftError(403, 'FORBIDDEN', 'Forbidden');
      },
    },
    (socket) => {
      let user: string | undefined;
      let alive = true;
      const deadline = setTimeout(() => socket.terminate(), 8000);
      socket.on('pong', () => {
        alive = true;
      });
      let heartbeat: NodeJS.Timeout | undefined;
      socket.on('close', () => {
        clearTimeout(deadline);
        clearInterval(heartbeat);
        if (!user) return;
        const peers = users.get(user);
        peers?.delete(socket);
        if (!peers?.size) users.delete(user);
        if (!users.size) stopListener();
      });
      let started = false;
      socket.on('message', async (data) => {
        if (started || !key || !database) return socket.terminate();
        started = true;
        try {
          const { payload } = await jwtVerify(data.toString(), key, {
            audience,
            algorithms: ['HS256'],
          });
          if (!payload.sub || typeof payload.user !== 'string' || socket.readyState !== socket.OPEN)
            return socket.terminate();
          user = payload.user;
          const peers = users.get(user) ?? new Map<WebSocket, Peer>();
          users.set(user, peers);
          const peer = { session: payload.sub, ready: false, expires: Infinity };
          peers.set(socket, peer);
          await listen();
          // LISTEN first, then validate the session: logout cannot be missed in between.
          const session = await db.session.findUnique({
            where: { id: peer.session },
            select: { userId: true, expiresAt: true },
          });
          if (
            !session ||
            session.userId !== user ||
            session.expiresAt.getTime() <= Date.now() ||
            socket.readyState !== socket.OPEN
          )
            return socket.terminate();
          peer.expires = session.expiresAt.getTime();
          peer.ready = true;
          clearTimeout(deadline);
          socket.send(JSON.stringify({ ready: user }));
          heartbeat = setInterval(() => {
            if (!alive || Date.now() >= peer.expires) return socket.terminate();
            alive = false;
            socket.ping();
            socket.send('heartbeat');
          }, 25000).unref();
        } catch {
          socket.terminate();
        }
      });
    },
  );
  app.addHook('onClose', async () => {
    stopListener();
  });
}
