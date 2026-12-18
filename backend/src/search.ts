import { listingSearchTerm, motorcycleSearchParts, requestedMotorcycleName } from './motorcycle-search-names.js';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { searchListings } from './catalog.js';

interface SearchQuery {
  q: string;
  limit?: number;
  cursor?: string;
}

export function registerSearch(app: FastifyInstance, db: PrismaClient) {
  const text = { type: 'string' };
  app.get<{ Querystring: SearchQuery }>(
    '/api/v1/search',
    {
      schema: {
        operationId: 'globalSearch',
        querystring: {
          type: 'object',
          required: ['q'],
          properties: {
            q: { type: 'string', maxLength: 200 },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            cursor: { type: 'string', minLength: 1, maxLength: 512 },
          },
          additionalProperties: false,
        },
        response: {
          200: {
            type: 'object',
            required: ['items', 'nextCursor', 'total'],
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['type', 'id', 'title', 'subtitle', 'url', 'imageUrl'],
                  properties: {
                    type: { type: 'string', enum: ['listing'] },
                    id: text,
                    title: text,
                    subtitle: text,
                    imageUrl: text,
                    url: text,
                  },
                },
              },
              related: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['title', 'url', 'type'],
                  properties: { title: text, url: text, type: text },
                },
              },
              total: { type: 'integer', minimum: 0 },
              nextCursor: { type: 'string', nullable: true },
            },
          },
          400: { $ref: 'ApiError#' },
        },
      },
    },
    async (request) => {
      const term = listingSearchTerm(request.query.q);
      const name = requestedMotorcycleName(request.query.q);
      const { items, nextCursor, total } = await searchListings(db, {
        ...request.query,
        q: name ?? term,
        type: name ? 'motorcycle' : undefined,
      });
      const tokens = term.match(/[\p{L}\p{N}]+/gu) ?? [];
      const filters = tokens.map((token) => ({ contains: token, mode: 'insensitive' as const }));
      const [events, models, topics] =
        tokens.length && !request.query.cursor
          ? await Promise.all([
              db.portalEvent.findMany({
                where: {
                  state: 'approved',
                  AND: filters.map((filter) => ({ OR: [{ title: filter }, { city: filter }] })),
                },
                take: 10,
                orderBy: { date: 'desc' },
                select: { id: true, title: true },
              }),
              db.journalModel.findMany({
                where: {
                  AND: motorcycleSearchParts(term).map((variants) => ({
                    OR: variants.flatMap((contains) => {
                      const filter = { contains, mode: 'insensitive' as const };
                      return [{ brand: filter }, { model: filter }];
                    }),
                  })),
                },
                take: 10,
                orderBy: { brand: 'asc' },
                select: { id: true, brand: true, model: true },
              }),
              db.forumEntry.findMany({
                where: {
                  parentId: null,
                  hidden: false,
                  AND: filters.map((filter) => ({ OR: [{ title: filter }, { body: filter }] })),
                },
                select: { id: true, title: true, category: true },
                orderBy: [{ pinned: 'desc' }, { activity: 'desc' }],
                take: 10,
              }),
            ])
          : [[], [], []];
      return {
        ...(events.length || models.length || topics.length
          ? {
              related: [
                ...topics.map((topic) => ({
                  type: 'Форум',
                  title: topic.title!,
                  url: '/forum/' + topic.category + '/' + topic.id,
                })),
                ...events.map((e) => ({
                  type: 'Событие',
                  title: e.title,
                  url: '/events/' + encodeURIComponent(e.id),
                })),
                ...models.map((m) => ({
                  type: 'Модель',
                  title: m.brand + ' ' + m.model,
                  url: '/journal/' + m.id,
                })),
              ],
            }
          : {}),
        items: items.map(({ id, title, city, imageUrl }) => ({
          type: 'listing',
          id,
          title,
          subtitle: city,
          imageUrl,
          url: '/listings/' + encodeURIComponent(id),
        })),
        nextCursor,
        total,
      };
    },
  );
}
