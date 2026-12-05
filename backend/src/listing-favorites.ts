import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { cursorFor, readCursor } from './catalog.js';
import { DraftError } from './drafts/access.js';

const path = '/api/v1/me/listing-favorites';
const string = { type: 'string' } as const;
const integer = { type: 'integer' } as const;
const number = { type: 'number' } as const;
const dto = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const params = dto({ id: { type: 'string', minLength: 1, maxLength: 200 } });
const empty = dto({});
const errors = Object.fromEntries(
  [400, 401, 403, 404].map((code) => [code, { $ref: 'ApiError#' }]),
);
const notice = dto({ version: integer, from: number, to: number, currency: string, date: string });
const item = dto({
  id: string,
  title: string,
  imageUrl: string,
  available: { type: 'boolean' },
  type: string,
  price: number,
  currency: string,
  dealMode: string,
  notice: { anyOf: [notice, { type: 'null' }] },
  unread: { type: 'boolean' },
});

export function registerListingFavorites(app: FastifyInstance, db: PrismaClient) {
  app.get(
    path,
    {
      schema: {
        operationId: 'listingFavoriteState',
        response: {
          200: dto({
            items: { type: 'array', items: dto({ id: string, unreadVersion: integer }) },
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const rows = await db.listingFavorite.findMany({
        where: { userId },
        select: {
          listingId: true,
          dropVersion: true,
          readVersion: true,
          listing: { select: { status: true, deletedAt: true } },
        },
      });
      return {
        items: rows.map((r) => ({
          id: r.listingId,
          unreadVersion:
            r.listing.status === 'published' &&
            !r.listing.deletedAt &&
            r.dropVersion > r.readVersion
              ? r.dropVersion
              : 0,
        })),
      };
    },
  );
  app.get<{ Querystring: { cursor?: string; alerts?: boolean } }>(
    path + '/items',
    {
      schema: {
        operationId: 'listFavoriteListings',
        querystring: {
          type: 'object',
          properties: { cursor: { type: 'string', maxLength: 512 }, alerts: { type: 'boolean' } },
          additionalProperties: false,
        },
        response: {
          200: dto({
            items: { type: 'array', items: item },
            nextCursor: { type: 'string', nullable: true },
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const mark = req.query.cursor && readCursor(req.query.cursor);
      if (req.query.cursor && !mark)
        throw new DraftError(400, 'INVALID_CURSOR', 'Некорректный курсор.');
      const sortDate = req.query.alerts ? 'droppedAt' : 'createdAt';
      const rows = await db.listingFavorite.findMany({
        where: {
          userId,
          ...(req.query.alerts && {
            dropVersion: { gt: db.listingFavorite.fields.readVersion },
            listing: { status: 'published', deletedAt: null },
          }),
          ...(mark && {
            OR: [
              { [sortDate]: { lt: mark.at } },
              { [sortDate]: mark.at, listingId: { lt: mark.id } },
            ],
          }),
        },
        include: {
          listing: {
            select: {
              title: true,
              imageUrl: true,
              price: true,
              currency: true,
              dealMode: true,
              type: true,
              status: true,
              deletedAt: true,
            },
          },
        },
        orderBy: [{ [sortDate]: 'desc' }, { listingId: 'desc' }],
        take: 25,
      });
      const page = rows.slice(0, 24);
      return {
        items: page.map((r) => {
          const l = r.listing;
          const available = l.status === 'published' && !l.deletedAt;
          return {
            id: r.listingId,
            title: available ? l.title : '',
            imageUrl: available ? l.imageUrl : '',
            available,
            type: l.type,
            price: available ? l.price.toNumber() : 0,
            currency: l.currency,
            dealMode: l.dealMode,
            unread: available && r.dropVersion > r.readVersion,
            notice:
              available && r.droppedAt
                ? {
                    version: r.dropVersion,
                    from: r.oldPrice!.toNumber(),
                    to: r.newPrice!.toNumber(),
                    currency: r.dropCurrency!,
                    date: r.droppedAt.toISOString(),
                  }
                : null,
          };
        }),
        nextCursor: rows.length > 24 ? cursorFor(page[23][sortDate]!, page[23].listingId) : null,
      };
    },
  );
  app.put<{ Params: { id: string } }>(
    path + '/:id',
    { schema: { operationId: 'saveFavoriteListing', params, response: { 200: empty, ...errors } } },
    async (req) => {
      const { userId } = await requireSession(db, req);
      await db.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM listings WHERE id=${req.params.id} AND status='published' AND "deletedAt" IS NULL FOR SHARE`;
        if (!rows.length) throw new DraftError(404, 'NOT_FOUND', 'Объявление недоступно.');
        await tx.listingFavorite.createMany({
          data: [{ userId, listingId: req.params.id }],
          skipDuplicates: true,
        });
      });
      return {};
    },
  );
  app.delete<{ Params: { id: string } }>(
    path + '/:id',
    {
      schema: { operationId: 'removeFavoriteListing', params, response: { 200: empty, ...errors } },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      await db.listingFavorite.deleteMany({ where: { userId, listingId: req.params.id } });
      return {};
    },
  );
  app.post<{ Params: { id: string }; Body: { version: number } }>(
    path + '/:id/read',
    {
      schema: {
        operationId: 'readListingDiscount',
        params,
        body: dto({ version: { type: 'integer', minimum: 1, maximum: 2147483647 } }),
        response: { 200: empty, ...errors },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      await db.listingFavorite.updateMany({
        where: {
          userId,
          listingId: req.params.id,
          dropVersion: { gte: req.body.version },
          readVersion: { lt: req.body.version },
        },
        data: { readVersion: req.body.version },
      });
      return {};
    },
  );
}
