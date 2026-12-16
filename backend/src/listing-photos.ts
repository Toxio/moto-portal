import { dangerouslyDeleteByTag } from '@vercel/functions';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { DraftError } from './drafts/access.js';
import type { MediaStorage } from './media-storage.js';

const tag = (id: string) => 'listing-photos-' + id;

export function publicPhotoUrl(url: string) {
  return url.replace(/^\/api\/v1\/media\/([0-9a-f-]{36})$/i, '/api/v1/listing-photos/$1');
}

export async function purgeListingPhotos(id: string) {
  // A failed CDN request must not turn a committed edit into a failed mutation.
  try {
    await dangerouslyDeleteByTag(tag(id), { revalidationDeadlineSeconds: 0 });
  } catch {
    console.warn('Listing photo cache purge failed. Entries expire within five minutes.', id);
  }
}

export function registerListingPhotos(
  app: FastifyInstance,
  db: PrismaClient,
  storage: MediaStorage,
) {
  for (const thumbnail of [false, true]) {
    app.get<{ Params: { id: string } }>(
      '/api/v1/listing-photos/:id' + (thumbnail ? '/thumbnail' : ''),
      {
        schema: {
          operationId: thumbnail ? 'getPublicListingThumbnail' : 'getPublicListingPhoto',
          params: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'string', format: 'uuid' } },
          },
          response: { 404: { $ref: 'ApiError#' } },
        },
        config: {
          swaggerTransform: ({ schema, url }) => ({
            schema: {
              ...schema,
              response: {
                404: { $ref: 'ApiError#' },
                304: { description: 'Not modified' },
                200: {
                  content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
                },
              },
            },
            url,
          }),
        },
      },
      async (req, reply) => {
        reply.header('Cache-Control', 'private, no-store');
        const { id } = req.params;
        const path = '/api/v1/media/' + id;
        const etag = '"' + id + (thumbnail ? '-thumb' : '-main') + '"';
        const validators = req.headers['if-none-match']
          ?.split(',')
          .map((v) => v.trim().replace(/^W\//, ''));
        const unchanged = validators?.includes(etag) || validators?.includes('*');
        const importedBytes = unchanged
          ? Prisma.sql`NULL::bytea`
          : thumbnail
            ? Prisma.sql`p.thumbnail`
            : Prisma.sql`p.image`;
        const visible = Prisma.sql`l.status = 'published' AND l."deletedAt" IS NULL
          AND (l."imageUrl" = ${path} OR ${path} = ANY(l."imageUrls"))`;
        const [photo] = await db.$queryRaw<{ listingId: string; bytes: Uint8Array | null }[]>`
          SELECT l.id AS "listingId", NULL::bytea AS bytes
          FROM media m JOIN listing_drafts d ON d.id = m."draftId" JOIN listings l ON l.id = d."listingId"
          WHERE m.id = ${id} AND m.status = 'ready' AND d.status = 'published' AND ${visible}
          UNION ALL
          SELECT l.id, ${importedBytes}
          FROM imported_listing_photos p JOIN listings l ON l.id = p."listingId"
          WHERE p.id = ${id}::uuid AND ${visible}
          LIMIT 1`;
        if (!photo) throw new DraftError(404, 'NOT_FOUND', 'Фотография не найдена.');
        const bytes = unchanged
          ? undefined
          : photo.bytes
            ? Buffer.from(photo.bytes)
            : await storage.get(id, thumbnail ? 'thumbnail' : 'main');
        reply
          .type('image/webp')
          .header('Cross-Origin-Resource-Policy', 'same-origin')
          .header('Cache-Control', 'public, max-age=0, must-revalidate')
          .header('Vercel-CDN-Cache-Control', 'public, s-maxage=300, must-revalidate')
          .header('Vercel-Cache-Tag', tag(photo.listingId))
          .header('ETag', etag);
        return unchanged ? reply.code(304).send() : reply.send(bytes);
      },
    );
  }
}
