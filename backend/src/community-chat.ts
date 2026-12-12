import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';
import { messageBody } from './chat-schemas.js';

const path = '/api/v1/community/:room/messages';
const roomNames = ['general', 'repair', 'rides'] as const;
type RoomParams = { room: (typeof roomNames)[number] };
const params = {
  type: 'object',
  required: ['room'],
  properties: { room: { type: 'string', enum: roomNames } },
} as const;
const select = {
  id: true,
  clientMessageId: true,
  text: true,
  createdAt: true,
  senderId: true,
  sender: { select: { nickname: true } },
} as const;
const message = {
  type: 'object',
  required: Object.keys(select),
  properties: {
    id: { type: 'integer' },
    clientMessageId: { type: 'string' },
    text: { type: 'string' },
    createdAt: { type: 'string', format: 'date-time' },
    senderId: { type: 'string' },
    sender: {
      type: 'object',
      required: ['nickname'],
      properties: { nickname: { type: 'string' } },
    },
  },
} as const;
const error = { $ref: 'ApiError#' };

export function registerCommunityChat(app: FastifyInstance, db: PrismaClient) {
  app.get<{ Params: RoomParams; Querystring: { before?: number } }>(
    path,
    {
      schema: {
        operationId: 'readCommunityChat',
        params,
        querystring: {
          type: 'object',
          properties: { before: { type: 'integer', minimum: 1, maximum: 2147483647 } },
        },
        response: {
          200: {
            type: 'object',
            required: ['items', 'hasOlder'],
            properties: {
              items: { type: 'array', items: message },
              hasOlder: { type: 'boolean' },
            },
          },
          400: error,
          401: error,
        },
      },
    },
    async (request, reply) => {
      await requireSession(db, request);
      const { room } = request.params;
      reply.header('Cache-Control', 'private, no-store');
      const rows = await db.communityMessage.findMany({
        where: { room, id: { lt: request.query.before } },
        select,
        orderBy: { id: 'desc' },
        take: 51,
      });
      return { items: rows.slice(0, 50).reverse(), hasOlder: rows.length > 50 };
    },
  );

  app.post<{ Params: RoomParams; Body: { clientMessageId: string; text: string } }>(
    path,
    {
      schema: {
        operationId: 'sendCommunityMessage',
        params,
        body: messageBody,
        response: { 200: message, 400: error, 401: error, 403: error, 409: error, 429: error },
      },
    },
    async (request) => {
      const { userId: senderId } = await requireSession(db, request);
      const { room } = request.params;
      const { clientMessageId } = request.body;
      const text = request.body.text.trim();
      if (!text) throw new DraftError(400, 'EMPTY_MESSAGE', 'Введите текст сообщения.');
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${senderId} FOR NO KEY UPDATE`;
        const existing = await tx.communityMessage.findUnique({
          where: { room_senderId_clientMessageId: { room, senderId, clientMessageId } },
          select,
        });
        if (existing) {
          if (existing.text !== text)
            throw new DraftError(409, 'MESSAGE_ID_REUSED', 'Сообщение уже отправлено.');
          return existing;
        }
        const recent = await tx.communityMessage.count({
          where: { senderId, createdAt: { gt: new Date(Date.now() - 60000) } },
        });
        if (recent >= 20)
          throw new DraftError(
            429,
            'MESSAGE_RATE_LIMIT',
            'Слишком много сообщений. Повторите через минуту.',
          );
        return tx.communityMessage.create({
          data: { room, senderId, clientMessageId, text },
          select,
        });
      });
    },
  );
}
