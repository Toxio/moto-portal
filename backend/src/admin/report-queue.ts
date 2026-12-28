import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
export function registerReportQueue(panel: FastifyInstance, db: PrismaClient) {
  const path = '/admin/report-queue';
  panel.get<{ Querystring: { kind?: string; reviewed?: boolean; page?: number } }>(
    path,
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: ['user', 'listing'] },
            reviewed: { type: 'boolean' },
            page: { type: 'integer', minimum: 1, maximum: 100000 },
          },
        },
      },
    },
    async ({ query }) => {
      if (query.kind === 'user') {
        const rows = await db.chatReport.findMany({
          where: { reviewed: query.reviewed ?? false },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: ((query.page ?? 1) - 1) * 25,
          take: 26,
          select: {
            id: true,
            reason: true,
            createdAt: true,
            peer: { select: { id: true, nickname: true } },
            reporter: { select: { nickname: true } },
          },
        });
        return { rows: rows.slice(0, 25), hasMore: rows.length > 25 };
      }
      const rows = await db.listingReport.findMany({
        where: { reviewed: query.reviewed ?? false },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: ((query.page ?? 1) - 1) * 25,
        take: 26,
        select: {
          id: true,
          reason: true,
          createdAt: true,
          listing: { select: { id: true, title: true } },
        },
      });
      return { rows: rows.slice(0, 25), hasMore: rows.length > 25 };
    },
  );
  panel.post<{ Body: { id: string; kind?: string } }>(
    path,
    {
      schema: {
        body: {
          type: 'object',
          required: ['id'],
          additionalProperties: false,
          properties: {
            kind: { type: 'string', enum: ['user', 'listing'] },
            id: { type: 'string', minLength: 1, maxLength: 128 },
          },
        },
      },
    },
    async (request, reply) => {
      const actorId = request.getDecorator<{ adminUser: { id: string } }>('session').adminUser.id;
      await db.$transaction(async (tx) => {
        const args = {
          where: { id: request.body.id, reviewed: false },
          data: { reviewed: true },
        };
        const userReport = request.body.kind === 'user';
        const { count } = userReport
          ? await tx.chatReport.updateMany(args)
          : await tx.listingReport.updateMany(args);
        if (count)
          await tx.staffAuditLog.create({
            data: {
              actorId,
              resource: userReport ? 'ChatReport' : 'ListingReport',
              recordId: request.body.id,
              action: 'reviewed',
            },
          });
      });
      return reply.code(204).send();
    },
  );
}
