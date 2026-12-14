import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { getSession, requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';
import { preparePhoto, IMAGE_TYPES } from './media-images.js';
import { storedMediaBytes } from './media-budget.js';
import { visiblePresence } from './map.js';

export function registerProfileAvatars(app: FastifyInstance, db: PrismaClient, budget: number) {
  const own = '/api/v1/me/avatar';
  const maxBytes = 4 * 1024 * 1024;
  const empty = { 204: { type: 'null' } };
  type NicknameChange = { nickname?: string };
  const querystring = {
    type: 'object',
    additionalProperties: false,
    properties: {
      nickname: { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' },
    },
  };
  app.put<{ Body: Buffer; Querystring: NicknameChange }>(
    own,
    {
      onRequest: async (req) => {
        await requireSession(db, req);
      },
      bodyLimit: maxBytes,
      schema: {
        operationId: 'uploadProfileAvatar',
        querystring,
        consumes: IMAGE_TYPES,
        response: empty,
      },
      config: {
        swaggerTransform: ({ schema, url }) => ({
          schema: { ...schema, body: { type: 'string', format: 'binary' } },
          url,
        }),
      },
    },
    async (req, reply) => {
      const { userId } = await requireSession(db, req);
      if (!Buffer.isBuffer(req.body))
        throw new DraftError(415, 'INVALID_PHOTO', 'Выберите фотографию.');
      if (req.body.byteLength > maxBytes)
        throw new DraftError(413, 'PHOTO_TOO_LARGE', 'Выберите фото до 4 МБ.');
      const { thumbnail } = await preparePhoto(
        req.body,
        req.headers['content-type']?.split(';')[0] ?? '',
      );
      const data = { revision: randomUUID(), image: new Uint8Array(thumbnail) };
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
        if (req.query.nickname !== undefined)
          await tx.user.update({
            where: { id: userId },
            data: { nickname: req.query.nickname.trim() },
          });
        const old = await tx.profileAvatar.findUnique({
          where: { userId },
          select: { image: true },
        });
        if (
          (await storedMediaBytes(tx)) + BigInt(thumbnail.length - (old?.image.length ?? 0)) >
          BigInt(budget)
        )
          throw new DraftError(507, 'MEDIA_STORAGE_FULL', 'Хранилище фотографий заполнено.');
        await tx.profileAvatar.upsert({
          where: { userId },
          create: { userId, ...data },
          update: data,
        });
      });
      return reply.code(204).send();
    },
  );
  app.delete<{ Querystring: NicknameChange }>(
    own,
    { schema: { operationId: 'removeProfileAvatar', querystring, response: empty } },
    async (req, reply) => {
      const { userId } = await requireSession(db, req);
      await db.$transaction([
        db.user.update({
          where: { id: userId },
          data: { useAvatarOnMap: false, nickname: req.query.nickname?.trim() },
        }),
        db.profileAvatar.deleteMany({ where: { userId } }),
      ]);
      return reply.code(204).send();
    },
  );
  app.get<{ Params: { revision: string } }>(
    '/api/v1/avatars/:revision',
    {
      schema: {
        operationId: 'getProfileAvatar',
        response: { 404: { $ref: 'ApiError#' } },
        params: {
          type: 'object',
          properties: { revision: { type: 'string', format: 'uuid' } },
          required: ['revision'],
        },
      },
      config: {
        swaggerTransform: ({ schema, url }) => ({
          schema: {
            ...schema,
            response: {
              404: { $ref: 'ApiError#' },
              200: { content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } } },
            },
          },
          url,
        }),
      },
    },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const session = await getSession(db, req);
      const photo = await db.profileAvatar.findFirst({
        where: {
          revision: req.params.revision,
          OR: [
            ...(session ? [{ userId: session.userId }] : []),
            {
              user: { useAvatarOnMap: true, mapPresence: visiblePresence(false) },
            },
          ],
        },
        select: { image: true },
      });
      if (!photo) throw new DraftError(404, 'NOT_FOUND', 'Фото недоступно.');
      return reply.type('image/webp').send(Buffer.from(photo.image));
    },
  );
}
