import {
  listingSearchTerm,
  motorcycleSearchParts,
  requestedMotorcycleName,
} from './motorcycle-search-names.js';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { interpretMarketplaceSearch, validateSuggestion } from './listing-ai.js';
import { contentLanguage } from './language.js';
import { DraftError } from './drafts/access.js';
import { InvalidListingQuery, searchListings, type ListingFilters } from './catalog.js';

interface SearchQuery {
  q: string;
  limit?: number;
  cursor?: string;
  view?: 'catalog';
}

type Suggestion = Record<string, string | number>;

// URL parameters for the catalog use tab and one selected size; the DB query uses type and an array.
function catalogFilters(suggestion: Suggestion): ListingFilters {
  const { tab, gearSizes, part, ...fields } = suggestion;
  return {
    ...fields,
    type: tab === 'parts' ? 'part' : tab === 'gear' ? 'gear' : 'motorcycle',
    partId: typeof part === 'string' ? part : undefined,
    gearSizes: typeof gearSizes === 'string' ? [gearSizes] : undefined,
  };
}

function portalPage(page: Awaited<ReturnType<typeof searchListings>>, suggestion?: Suggestion) {
  const cursor = page.nextCursor;
  return {
    items: page.items.map(({ id, title, city, imageUrl }) => ({
      type: 'listing',
      id,
      title,
      subtitle: city,
      imageUrl,
      url: '/listings/' + encodeURIComponent(id),
    })),
    // Carry the validated interpretation forward so pagination never calls the model again.
    nextCursor:
      cursor && suggestion
        ? 'ai.' + Buffer.from(JSON.stringify([cursor, suggestion])).toString('base64url')
        : cursor,
    total: page.total,
  };
}

function readSearchCursor(value: string) {
  try {
    const [cursor, raw] = JSON.parse(Buffer.from(value.slice(3), 'base64url').toString());
    if (typeof cursor !== 'string' || !cursor || cursor.length > 512) throw Error();
    return { cursor, suggestion: validateSuggestion(raw, 'search') };
  } catch {
    throw new InvalidListingQuery('Invalid search cursor');
  }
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
            q: { type: 'string', maxLength: 1000 },
            view: { type: 'string', enum: ['catalog'] },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            cursor: { type: 'string', minLength: 1, maxLength: 4096 },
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
              catalogQuery: text,
              aiUnavailable: { type: 'boolean' },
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
    async (request, reply) => {
      if (request.query.cursor?.startsWith('ai.')) {
        const { cursor, suggestion } = readSearchCursor(request.query.cursor);
        const page = await searchListings(db, {
          ...catalogFilters(suggestion),
          limit: request.query.limit,
          cursor,
        });
        return portalPage(page, suggestion);
      }
      const term = listingSearchTerm(request.query.q);
      const name = requestedMotorcycleName(request.query.q);
      const page = await searchListings(db, {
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
      if (
        !page.total &&
        !events.length &&
        !models.length &&
        !topics.length &&
        !request.query.cursor &&
        tokens.length &&
        request.method === 'GET'
      ) {
        let suggestion: Suggestion;
        try {
          suggestion = await interpretMarketplaceSearch(
            db,
            request,
            request.query.q,
            contentLanguage(request, reply),
          );
        } catch (error) {
          if (!(error instanceof DraftError)) throw error;
          return { ...portalPage(page), aiUnavailable: true };
        }
        if (Object.keys(suggestion).length) {
          const catalogQuery = new URLSearchParams(
            Object.entries(suggestion).map(([k, v]) => [k, String(v)]),
          ).toString();
          const needsCurrency =
            (suggestion.minPrice !== undefined || suggestion.maxPrice !== undefined) &&
            !suggestion.currency;
          if (request.query.view === 'catalog' || needsCurrency)
            return { ...portalPage(page), catalogQuery };
          const matches = await searchListings(db, {
            ...catalogFilters(suggestion),
            limit: request.query.limit,
          });
          return { ...portalPage(matches, suggestion), catalogQuery };
        }
      }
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
        ...portalPage(page),
      };
    },
  );
}
