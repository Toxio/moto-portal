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
import {
  InvalidListingQuery,
  listingSchema,
  searchListings,
  type ListingFilters,
} from './catalog.js';

interface SearchQuery {
  q: string;
  limit?: number;
  cursor?: string;
  view?: 'catalog' | 'cards';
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

// Project only fields displayed by the shared listing card. The default response stays compact.
const cardKeys = [
  'id',
  'type',
  'title',
  'imageUrl',
  'price',
  'currency',
  'isPremium',
  'city',
  'year',
  'mileageKm',
  'motorcycle',
  'dealMode',
  'negotiable',
  'source',
  'sourceLabel',
] as const;
const cardSchema = {
  type: 'object',
  properties: {
    ...Object.fromEntries(cardKeys.map((key) => [key, listingSchema.properties[key]])),
    motorcycle: {
      type: 'object',
      additionalProperties: false,
      properties: {
        engine: listingSchema.properties.motorcycle.properties.engine,
        terms: listingSchema.properties.motorcycle.properties.terms,
        negotiable: listingSchema.properties.motorcycle.properties.negotiable,
      },
    },
  },
  required: cardKeys.filter((key) => (listingSchema.required as readonly string[]).includes(key)),
};
function portalPage(
  page: Awaited<ReturnType<typeof searchListings>>,
  suggestion?: Suggestion,
  cards = false,
) {
  const cursor = page.nextCursor;
  return {
    items: page.items.map((listing) => ({
      type: 'listing',
      id: listing.id,
      title: listing.title,
      subtitle: listing.city,
      imageUrl: listing.imageUrl,
      url: '/listings/' + encodeURIComponent(listing.id),
      ...(cards && { card: listing }),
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
            view: { type: 'string', enum: ['catalog', 'cards'] },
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
                    card: cardSchema,
                    url: text,
                  },
                },
              },
              catalogQuery: text,
              aiUnavailable: { type: 'boolean' },
              aiRateLimited: { type: 'boolean' },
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
        return portalPage(page, suggestion, request.query.view === 'cards');
      }
      const term = listingSearchTerm(request.query.q);
      const name = requestedMotorcycleName(request.query.q);
      const tokens = term.match(/[\p{L}\p{N}]+/gu) ?? [];
      const canInterpret = !request.query.cursor && request.method === 'GET' && tokens.length > 0;
      const page = await searchListings(db, {
        ...request.query,
        q: name ?? term,
        type: name ? 'motorcycle' : undefined,
      }, { assessProductMatch: canInterpret && !name && tokens.length > 1 });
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
      const related = [
        ...topics.map((topic) => ({
          type: 'Форум',
          title: topic.title!,
          url: '/forum/' + topic.category + '/' + topic.id,
        })),
        ...events.map((event) => ({
          type: 'Событие',
          title: event.title,
          url: '/events/' + encodeURIComponent(event.id),
        })),
        ...models.map((model) => ({
          type: 'Модель',
          title: model.brand + ' ' + model.model,
          url: '/journal/' + model.id,
        })),
      ];
      const cards = request.query.view === 'cards';
      const literal = {
        ...(related.length > 0 && { related }),
        ...portalPage(page, undefined, cards),
      };
      const empty = !page.total && !related.length;
      const descriptionOnly = page.total > 0 && page.hasProductMatch === false;
      if (canInterpret && (empty || descriptionOnly)) {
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
          if (error.code === 'RATE_LIMITED') return { ...literal, aiRateLimited: true };
          return { ...literal, aiUnavailable: true };
        }
        const keys = Object.keys(suggestion);
        // Keep literal hits if the interpreter can only name a whole catalog tab.
        if (keys.length && (empty || keys.some((key) => key !== 'tab'))) {
          const catalogQuery = new URLSearchParams(
            Object.entries(suggestion).map(([k, v]) => [k, String(v)]),
          ).toString();
          const needsCurrency =
            (suggestion.minPrice !== undefined || suggestion.maxPrice !== undefined) &&
            !suggestion.currency;
          if (request.query.view === 'catalog' || needsCurrency)
            return { ...literal, catalogQuery };
          const matches = await searchListings(db, {
            ...catalogFilters(suggestion),
            limit: request.query.limit,
          });
          return {
            ...(related.length > 0 && { related }),
            ...portalPage(matches, suggestion, cards),
            catalogQuery,
          };
        }
      }
      return literal;
    },
  );
}
