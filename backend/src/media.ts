import { registerListingPhotos } from './listing-photos.js';
import { registerProfileAvatars } from './profile-avatars.js';
import { registerEventPhotos, cleanupEventPhotos } from './event-photos.js';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { DraftError, lockOwnedDraft, requireActiveVersion } from './drafts/access.js';
import { getSession, requireSession } from './auth/session.js';
import { getDraftDto } from './drafts/data.js';
import { draftParams, draftResponse, versionBody, versionProperty } from './drafts/schema.js';
import { configuredMediaStorage, type MediaStorage } from './media-storage.js';
import { cleanupMedia, removeStoredPhotos } from './media-cleanup.js';
import { IMAGE_LIMIT, IMAGE_TYPES, preparePhoto } from './media-images.js';
import { mediaStorageBudget, reserveStorage } from './media-budget.js';

const mediaLimit = 8;
const mediaBase = '/api/v1/listing-drafts/:id/media';
const mediaId = { type: 'string', format: 'uuid' };
const binary = { type: 'string', format: 'binary' };
const notFound = () => new DraftError(404, 'NOT_FOUND', 'Фотография не найдена.');

export async function registerMedia(
  app: FastifyInstance,
  db: PrismaClient,
  options: { storage?: MediaStorage },
) {
  const storage = options.storage ?? configuredMediaStorage(process.env);
  const budget = mediaStorageBudget();
  app.addContentTypeParser(
    IMAGE_TYPES,
    { parseAs: 'buffer', bodyLimit: IMAGE_LIMIT },
    (_req, body, done) => done(null, body),
  );

  app.post<{ Params: { id: string }; Body: { version: number } }>(
    mediaBase,
    {
      schema: {
        operationId: 'reserveDraftPhoto',
        params: draftParams,
        body: versionBody,
        response: {
          ...draftResponse,
          200: {
            type: 'object',
            required: ['mediaId', 'uploadUrl', 'version'],
            properties: { mediaId, uploadUrl: { type: 'string' }, version: versionProperty },
          },
        },
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      return db.$transaction(async (tx) => {
        const id = request.params.id;
        const draft = await lockOwnedDraft(tx, id, ownerId);
        requireActiveVersion(draft, request.body.version);
        const photos = await tx.media.findMany({
          where: { draftId: id, status: { not: 'removed' } },
          select: { position: true },
          orderBy: { position: 'desc' },
        });
        if (photos.length >= mediaLimit)
          throw new DraftError(400, 'PHOTO_LIMIT', 'Можно прикрепить до восьми фотографий.');
        const photo = await tx.media.create({
          data: { draftId: id, position: (photos[0]?.position ?? -1) + 1 },
        });
        const { version } = await tx.listingDraft.update({
          where: { id },
          data: { version: { increment: 1 } },
        });
        return {
          mediaId: photo.id,
          version,
          uploadUrl: '/api/v1/listing-drafts/' + id + '/media/' + photo.id + '?version=' + version,
        };
      });
    },
  );

  app.put<{
    Params: { id: string; mediaId: string };
    Querystring: { version: number };
    Body: Buffer;
  }>(
    mediaBase + '/:mediaId',
    {
      bodyLimit: IMAGE_LIMIT,
      // Authenticate before buffering up to 8 MB. The handler rechecks the session after the transfer.
      onRequest: async (request) => {
        await requireSession(db, request);
      },
      schema: {
        operationId: 'uploadDraftPhoto',
        consumes: IMAGE_TYPES,
        params: {
          type: 'object',
          properties: { ...draftParams.properties, mediaId },
          required: ['id', 'mediaId'],
        },
        querystring: versionBody,
        response: {
          ...draftResponse,
          413: { $ref: 'ApiError#' },
          415: { $ref: 'ApiError#' },
          507: { $ref: 'ApiError#' },
        },
      },
      // Fastify parses the binary body directly. Expose its wire type to OpenAPI.
      config: {
        swaggerTransform: ({ schema, url }) => ({ schema: { ...schema, body: binary }, url }),
      },
    },
    async (request) => {
      const { id, mediaId } = request.params;
      const ownerId = (await requireSession(db, request)).user.id;
      const version = request.query.version;
      const existing = await db.media.findFirst({
        where: { id: mediaId, draftId: id, draft: { ownerId }, status: { not: 'removed' } },
        include: { draft: { select: { version: true, status: true } } },
      });
      if (!existing) throw notFound();
      if (existing.status === 'ready') return getDraftDto(db, id);
      requireActiveVersion(existing.draft, version);
      if (!Buffer.isBuffer(request.body))
        throw new DraftError(415, 'INVALID_PHOTO', 'Ожидается файл JPEG, PNG или WebP.');
      const image = await preparePhoto(
        request.body,
        request.headers['content-type']?.split(';')[0] ?? '',
      );
      const storageBytes = image.main.byteLength + image.thumbnail.byteLength;
      await reserveStorage(db, mediaId, storageBytes, budget);

      // One writer per draft. File keys are private until both renditions exist and the transaction commits.
      return db.$transaction(
        async (tx) => {
          const draft = await lockOwnedDraft(tx, id, ownerId);
          const photo = await tx.media.findFirst({
            where: { id: mediaId, draftId: id, status: { not: 'removed' } },
          });
          if (!photo) throw notFound();
          if (photo.status === 'ready') return getDraftDto(tx, id);
          requireActiveVersion(draft, version);
          await storage.put(photo.id, 'main', image.main);
          await storage.put(photo.id, 'thumbnail', image.thumbnail);
          await tx.media.update({
            where: { id: photo.id },
            data: {
              status: 'ready',
              width: image.width,
              height: image.height,
              byteSize: image.byteSize,
              storageBytes,
            },
          });
          await tx.listingDraft.update({ where: { id }, data: { version: { increment: 1 } } });
          return getDraftDto(tx, id);
        },
        { timeout: 25000 },
      );
    },
  );

  app.put<{ Params: { id: string }; Body: { version: number; ids: string[] } }>(
    mediaBase + '/order',
    {
      schema: {
        operationId: 'orderDraftPhotos',
        params: draftParams,
        body: {
          type: 'object',
          required: ['version', 'ids'],
          additionalProperties: false,
          properties: {
            version: versionProperty,
            ids: { type: 'array', uniqueItems: true, maxItems: mediaLimit, items: mediaId },
          },
        },
        response: draftResponse,
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      const { ids, version } = request.body;
      const { id } = request.params;
      const { updated, removed } = await db.$transaction(async (tx) => {
        const draft = await lockOwnedDraft(tx, id, ownerId);
        requireActiveVersion(draft, version);
        const photos = await tx.media.findMany({
          where: { draftId: id, status: { not: 'removed' } },
        });
        if (ids.some((photoId) => !photos.some((p) => p.id === photoId))) throw notFound();
        const removed = photos.filter((photo) => !ids.includes(photo.id)).map((photo) => photo.id);
        await tx.media.updateMany({
          where: { draftId: id, id: { in: removed } },
          data: { status: 'removed' },
        });
        for (const [position, photoId] of ids.entries()) {
          await tx.media.update({ where: { id: photoId }, data: { position } });
        }
        await tx.listingDraft.update({ where: { id }, data: { version: { increment: 1 } } });
        return { updated: await getDraftDto(tx, id), removed };
      });
      try {
        await removeStoredPhotos(db, storage, removed);
      } catch {
        request.log.warn('Photo deletion deferred to cleanup');
      }
      return updated;
    },
  );

  for (const thumbnail of [false, true]) {
    app.get<{ Params: { id: string } }>(
      '/api/v1/media/:id' + (thumbnail ? '/thumbnail' : ''),
      {
        schema: {
          operationId: thumbnail ? 'getPhotoThumbnail' : 'getPhoto',
          params: { type: 'object', properties: { id: mediaId }, required: ['id'] },
          response: { 404: { $ref: 'ApiError#' } },
        },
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
        const photo = await db.media.findFirst({
          where: {
            id: request.params.id,
            status: 'ready',
            draft: {
              OR: [
                {
                  status: 'published',
                  listing: {
                    status: 'published',
                    deletedAt: null,
                    OR: [
                      { imageUrl: '/api/v1/media/' + request.params.id },
                      { imageUrls: { has: '/api/v1/media/' + request.params.id } },
                    ],
                  },
                },
                ...(session
                  ? [{ status: { not: 'cancelled' as const }, ownerId: session.user.id }]
                  : []),
              ],
            },
          },
          select: { id: true },
        });
        let bytes: Buffer;
        if (photo) {
          bytes = await storage.get(photo.id, thumbnail ? 'thumbnail' : 'main');
        } else {
          const field = thumbnail ? 'thumbnail' : 'image';
          const imported = await db.importedListingPhoto.findFirst({
            where: {
              id: request.params.id,
              listing: {
                status: 'published',
                deletedAt: null,
                imageUrls: { has: '/api/v1/media/' + request.params.id },
              },
            },
            select: { [field]: true },
          });
          if (!imported) throw notFound();
          bytes = Buffer.from(imported[field]);
        }
        return reply
          .type('image/webp')
          .header('cross-origin-resource-policy', 'same-origin')
          .send(bytes);
      },
    );
  }

  registerListingPhotos(app, db, storage);
  registerProfileAvatars(app, db, budget);
  registerEventPhotos(app, db, storage, budget);

  let sweep: Promise<void> | undefined;
  const timer = setInterval(() => {
    sweep ??= cleanupMedia(db, storage)
      .then(() => cleanupEventPhotos(db, storage))
      .catch(() => app.log.warn('Photo cleanup will retry on the next sweep'))
      .finally(() => {
        sweep = undefined;
      });
  }, 10 * 60_000).unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await sweep;
    if (!options.storage) storage.close?.();
  });
}
