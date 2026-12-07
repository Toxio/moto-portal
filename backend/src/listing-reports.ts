import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { DraftError } from './drafts/access.js';
import { clientAddress, countAttempt } from './rate-limit.js';

export function registerListingReports(app: FastifyInstance, db: PrismaClient) {
  const error = { $ref: 'ApiError#' };
  app.post<{ Params: { id: string }; Body: { reason: string } }>(
    '/api/v1/listings/:id/reports',
    {
      bodyLimit: 8192,
      schema: {
        operationId: 'reportListing',
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', minLength: 1, maxLength: 128 } },
        },
        body: {
          type: 'object',
          required: ['reason'],
          additionalProperties: false,
          properties: { reason: { type: 'string', minLength: 1, maxLength: 1000, pattern: '\\S' } },
        },
        response: { 204: { type: 'null' }, 400: error, 403: error, 404: error, 429: error },
      },
    },
    async (request, reply) => {
      await db.passwordRateLimit.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await countAttempt(db, 'listing-report-ip', clientAddress(request), 10);
      await db.$transaction(async (tx) => {
        const [listing] = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM listings WHERE id = ${request.params.id} AND status = 'published' AND "deletedAt" IS NULL FOR SHARE`;
        if (!listing) throw new DraftError(404, 'NOT_FOUND', 'Объявление недоступно.');
        await tx.listingReport.create({
          data: { listingId: listing.id, reason: request.body.reason.trim() },
        });
      });
      return reply.code(204).send();
    },
  );
}
