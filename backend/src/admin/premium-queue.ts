import type { FastifyInstance } from 'fastify';
import type { PremiumState, PrismaClient } from '@prisma/client';
import { DraftError } from '../drafts/access.js';

const states = ['pending', 'approved', 'rejected', 'closed'];
export function registerPremiumQueue(panel: FastifyInstance, db: PrismaClient) {
  const path = '/admin/premium-queue';
  panel.get<{ Querystring: { state?: PremiumState; page?: number; countOnly?: boolean } }>(
    path,
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            state: { type: 'string', enum: states },
            page: { type: 'integer', minimum: 1, maximum: 100000 },
            countOnly: { type: 'boolean' },
          },
        },
      },
    },
    async ({ query }) => {
      const pending = await db.premiumRequest.count({ where: { state: 'pending' } });
      if (query.countOnly) return { pending };
      const state = query.state ?? 'pending';
      const order = state === 'pending' ? 'asc' : 'desc';
      const rows = await db.premiumRequest.findMany({
        where: { state },
        orderBy: [{ createdAt: order }, { id: order }],
        skip: ((query.page ?? 1) - 1) * 25,
        take: 26,
        select: {
          id: true,
          reason: true,
          createdAt: true,
          listing: {
            select: {
              id: true,
              title: true,
              status: true,
              deletedAt: true,
              imageUrl: true,
              owner: { select: { id: true, nickname: true } },
            },
          },
        },
      });
      return { pending, rows: rows.slice(0, 25), hasMore: rows.length > 25 };
    },
  );
  panel.post<{ Body: { id: string; decision: 'approved' | 'rejected'; reason?: string } }>(
    path,
    {
      schema: {
        body: {
          type: 'object',
          required: ['id', 'decision'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', minLength: 1, maxLength: 128 },
            decision: { type: 'string', enum: ['approved', 'rejected'] },
            reason: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (request, reply) => {
      const { id, decision } = request.body;
      const reason = decision === 'rejected' ? request.body.reason?.trim() : null;
      if (decision === 'rejected' && !reason)
        throw new DraftError(400, 'REASON_REQUIRED', 'Укажите причину отклонения.');
      const actorId = request.getDecorator<{ adminUser: { id: string } }>('session').adminUser.id;
      await db.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ listingId: string }[]>`
          SELECT l.id AS "listingId" FROM listings l JOIN premium_requests r ON r."listingId" = l.id
          WHERE r.id = ${id} AND l.status = 'published' AND l."deletedAt" IS NULL AND NOT l."isPremium"
          FOR UPDATE OF l`;
        if (
          !row ||
          !(
            await tx.premiumRequest.updateMany({
              where: { id, state: 'pending' },
              data: { state: decision, reason },
            })
          ).count
        )
          throw new DraftError(409, 'REQUEST_CLOSED', 'Заявка уже закрыта. Обновите список.');
        await tx.listing.update({
          where: { id: row.listingId },
          data: { ...(decision === 'approved' && { isPremium: true }), revision: { increment: 1 } },
        });
        await tx.staffAuditLog.create({
          data: { actorId, resource: 'PremiumRequest', recordId: id, action: decision },
        });
      });
      return reply.code(204).send();
    },
  );
}
