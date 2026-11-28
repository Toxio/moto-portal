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
                  required: ['type', 'id', 'title', 'subtitle', 'url'],
                  properties: {
                    type: { type: 'string', enum: ['listing'] },
                    id: text,
                    title: text,
                    subtitle: text,
                    url: text,
                  },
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
      const { items, nextCursor, total } = await searchListings(db, request.query);
      return {
        items: items.map(({ id, title, city }) => ({
          type: 'listing',
          id,
          title,
          subtitle: city,
          url: '/listings/' + encodeURIComponent(id),
        })),
        nextCursor,
        total,
      };
    },
  );
}
