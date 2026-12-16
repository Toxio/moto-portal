import { createHash } from 'node:crypto';
import { preparePhoto } from './media-images.js';
import { mediaStorageBudget, storedMediaBytes } from './media-budget.js';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';
import { messageBody } from './chat-schemas.js';

const path = '/api/v1/community/:room/messages';
const roomNames = ['general'] as const;
type RoomParams = { room: (typeof roomNames)[number] };
const params = {
  type: 'object',
  required: ['room'],
  properties: { room: { type: 'string', enum: roomNames } },
} as const;
const photoLimit = 3 * 1024 * 1024;
const select = {
  photo: { select: { width: true, height: true } },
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
    photo: {
      type: 'object',
      nullable: true,
      required: ['width', 'height'],
      properties: { width: { type: 'integer' }, height: { type: 'integer' } },
    },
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

export async function prepareAttachment(attachment: string) {
  const comma = attachment.indexOf(',');
  const match = /^data:(image\/(?:jpeg|png|webp));base64$/.exec(attachment.slice(0, comma));
  if (!match) throw new DraftError(400, 'INVALID_PHOTO', 'Выберите фотографию.');
  const bytes = Buffer.from(attachment.slice(comma + 1), 'base64');
  if (!bytes.length || bytes.length > photoLimit)
    throw new DraftError(400, 'INVALID_PHOTO', 'Выберите фотографию.');
  const prepared = await preparePhoto(bytes, match[1]);
  return {
    digest: createHash('sha256').update(bytes).digest('hex'),
    width: prepared.width,
    height: prepared.height,
    image: new Uint8Array(prepared.main),
    thumbnail: new Uint8Array(prepared.thumbnail),
  };
}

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

  app.get<{ Params: RoomParams & { id: number; variant: 'full' | 'thumb' } }>(
    path + '/:id/photo/:variant',
    {
      schema: {
        operationId: 'readCommunityPhoto',
        params: {
          type: 'object',
          required: ['room', 'id', 'variant'],
          properties: {
            ...params.properties,
            id: { type: 'integer', minimum: 1, maximum: 2147483647 },
            variant: { type: 'string', enum: ['full', 'thumb'] },
          },
        },
        response: { 401: error, 404: error },
      },
      config: {
        swaggerTransform: ({ schema, url }) => ({
          schema: {
            ...schema,
            response: {
              401: error,
              404: error,
              200: { content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } } },
            },
          },
          url,
        }),
      },
    },
    async (request, reply) => {
      await requireSession(db, request);
      const { id, room, variant } = request.params;
      const full = variant === 'full';
      const row = await db.communityPhoto.findFirst({
        where: { messageId: id, message: { room } },
        select: { image: full, thumbnail: !full },
      });
      if (!row) throw new DraftError(404, 'NOT_FOUND', 'Фотография не найдена.');
      return reply
        .header('Cache-Control', 'private, no-store')
        .header('Cross-Origin-Resource-Policy', 'same-origin')
        .type('image/webp')
        .send(Buffer.from(full ? row.image : row.thumbnail));
    },
  );

  app.post<{ Params: RoomParams; Body: { clientMessageId: string; text: string; photo?: string } }>(
    path,
    {
      bodyLimit: (4 * photoLimit) / 3 + 16384,
      onRequest: async (request) => {
        await requireSession(db, request);
      },
      schema: {
        operationId: 'sendCommunityMessage',
        params,
        body: {
          ...messageBody,
          properties: {
            ...messageBody.properties,
            text: { ...messageBody.properties.text, minLength: 0 },
            photo: { type: 'string', minLength: 1, maxLength: (4 * photoLimit) / 3 + 32 },
          },
          propertyNames: { enum: ['clientMessageId', 'text', 'photo'] },
        },
        response: {
          200: message,
          400: error,
          401: error,
          403: error,
          409: error,
          429: error,
          507: error,
        },
      },
    },
    async (request) => {
      const { userId: senderId } = await requireSession(db, request);
      const { room } = request.params;
      const { clientMessageId } = request.body;
      const text = request.body.text.trim();
      const attachment = request.body.photo;
      if (!text && !attachment)
        throw new DraftError(400, 'EMPTY_MESSAGE', 'Введите текст сообщения.');
      const attachmentData = attachment ? await prepareAttachment(attachment) : undefined;
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${senderId} FOR NO KEY UPDATE`;
        const existing = await tx.communityMessage.findUnique({
          where: { room_senderId_clientMessageId: { room, senderId, clientMessageId } },
          select: { ...select, photo: { select: { digest: true, width: true, height: true } } },
        });
        if (existing) {
          if (existing.text !== text || existing.photo?.digest !== attachmentData?.digest)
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
        if (attachmentData) {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
          const bytes = attachmentData.image.byteLength + attachmentData.thumbnail.byteLength;
          if ((await storedMediaBytes(tx)) + BigInt(bytes) > BigInt(mediaStorageBudget()))
            throw new DraftError(507, 'MEDIA_STORAGE_FULL', 'Хранилище фотографий заполнено.');
        }
        const message = await tx.communityMessage.create({
          data: {
            room,
            senderId,
            clientMessageId,
            text,
            photo: attachmentData && { create: attachmentData },
          },
          select,
        });
        // A notification becomes visible only if the insert commits.
        const payload = JSON.stringify({ room, id: message.id, message });
        // NOTIFY allows fewer than 8000 bytes. Long messages use a refresh hint.
        const event =
          Buffer.byteLength(payload) < 8000 ? payload : JSON.stringify({ room, id: message.id });
        await tx.$queryRaw`SELECT pg_notify('la_moto_chat_live', ${event})::text`;
        return message;
      });
    },
  );
}
