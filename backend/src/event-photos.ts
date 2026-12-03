import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { getSession, requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';
import { IMAGE_LIMIT, IMAGE_TYPES, preparePhoto } from './media-images.js';
import { storedMediaBytes } from './media-budget.js';
import type { MediaStorage } from './media-storage.js';

export const eventPhotoUrl = (id: string) => '/api/v1/event-photos/' + id;
const storageKey = (id: string) => 'event-' + id;
const missing = () => new DraftError(404, 'NOT_FOUND', 'Фотография недоступна.');
export const photoCutoff = () => new Date(Date.now() - 24 * 3600_000);
const params = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
};
const binary = { type: 'string', format: 'binary' };

export async function cleanupEventPhotos(db: PrismaClient, storage: MediaStorage) {
  const expired = { eventId: null, placeId: null, createdAt: { lt: photoCutoff() } };
  const photos = await db.eventPhoto.findMany({
    where: expired,
    select: { id: true },
    take: 10,
    orderBy: { createdAt: 'asc' },
  });
  for (const { id } of photos) {
    // Claim before deleting the object. Roll back the row on storage failure for the next sweep.
    await db.$transaction(
      async (tx) => {
        const removed = await tx.eventPhoto.deleteMany({ where: { id, ...expired } });
        if (removed.count) await storage.remove(storageKey(id));
      },
      { timeout: 20000 },
    );
  }
}

export function registerEventPhotos(
  app: FastifyInstance,
  db: PrismaClient,
  storage: MediaStorage,
  budget: number,
) {
  const path = '/api/v1/event-photos/:id';
  app.put<{ Params: { id: string }; Body: Buffer }>(
    path,
    {
      bodyLimit: IMAGE_LIMIT,
      onRequest: async (request) => {
        await requireSession(db, request);
      },
      schema: {
        operationId: 'uploadEventPhoto',
        params,
        consumes: IMAGE_TYPES,
        response: {
          200: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
        },
      },
      config: {
        swaggerTransform: ({ schema, url }) => ({ schema: { ...schema, body: binary }, url }),
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const { id } = request.params;
      if (!Buffer.isBuffer(request.body))
        throw new DraftError(415, 'INVALID_PHOTO', 'Выберите файл изображения.');
      const complete = await db.eventPhoto.findFirst({
        where: {
          id,
          ownerId: userId,
          ready: true,
          OR: [
            { placeId: { not: null } },
            { eventId: { not: null } },
            { createdAt: { gte: photoCutoff() } },
          ],
        },
        select: { id: true },
      });
      if (complete) return complete;
      const photo = await preparePhoto(
        request.body,
        request.headers['content-type']?.split(';')[0] ?? '',
      );
      const bytes = photo.main.byteLength;
      await cleanupEventPhotos(db, storage).catch(() =>
        request.log.warn('Event photo cleanup deferred'),
      );
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
        const old = await tx.eventPhoto.findUnique({ where: { id } });
        if (old && old.ownerId !== userId) throw missing();
        if (old?.ready) return;
        if (
          bytes > (old?.storageBytes ?? 0) &&
          (await storedMediaBytes(tx)) + BigInt(bytes - (old?.storageBytes ?? 0)) > BigInt(budget)
        )
          throw new DraftError(507, 'MEDIA_STORAGE_FULL', 'Хранилище фотографий заполнено.');
        await tx.eventPhoto.upsert({
          where: { id },
          create: { id, ownerId: userId, storageBytes: bytes },
          update: { storageBytes: Math.max(old?.storageBytes ?? 0, bytes) },
        });
      });
      await db.$transaction(
        async (tx) => {
          const [row] = await tx.$queryRaw<
            { ready: boolean }[]
          >`SELECT ready FROM "EventPhoto" WHERE id=${id}::uuid AND "ownerId"=${userId} FOR UPDATE`;
          if (!row) throw missing();
          if (!row.ready) {
            await storage.put(storageKey(id), 'main', photo.main);
            await tx.eventPhoto.update({
              where: { id },
              data: { ready: true, storageBytes: bytes },
            });
          }
        },
        { timeout: 25000 },
      );
      return { id };
    },
  );
  app.get<{ Params: { id: string } }>(
    path,
    {
      schema: { params, operationId: 'getEventPhoto', response: { 404: { $ref: 'ApiError#' } } },
      config: {
        swaggerTransform: ({ schema, url }) => ({
          schema: {
            ...schema,
            response: {
              404: { $ref: 'ApiError#' },
              200: { content: { 'image/webp': { schema: binary } } },
            },
          },
          url,
        }),
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      const session = await getSession(db, request);
      const row = await db.eventPhoto.findFirst({
        where: {
          id: request.params.id,
          ready: true,
          ...(session?.user.role !== 'admin' && {
            OR: [
              { event: { state: 'approved' } },
              { place: { state: 'approved' } },
              ...(session ? [{ ownerId: session.userId }] : []),
            ],
          }),
        },
        select: { id: true },
      });
      if (!row) throw missing();
      return reply
        .type('image/webp')
        .header('cross-origin-resource-policy', 'same-origin')
        .send(await storage.get(storageKey(row.id), 'main'));
    },
  );
}
