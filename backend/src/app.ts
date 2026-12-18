import { registerSupport } from './support.js';
import { registerChatLive } from './chat-live.js';
import { registerAnalytics } from './analytics.js';
import { registerForum } from './forum.js';
import { registerListingReports } from './listing-reports.js';
import { PrismaClient } from '@prisma/client';
import { registerAdmin } from './admin/panel.js';
import { registerDrafts } from './drafts/routes.js';
import { DraftError } from './drafts/access.js';
import { registerSessionRoutes } from './auth/session-routes.js';
import type { DevDraftOwner } from './config.js';
import { registerOAuth, readOAuthConfig, type OAuthConfig } from './auth/oauth.js';
import { registerMapPlaces } from './map-places.js';
import { registerMap } from './map.js';
import { registerListingFavorites } from './listing-favorites.js';
import { registerExchangeOffers } from './exchange-offers.js';
import { registerCommunityChat } from './community-chat.js';
import { registerListingChats } from './listing-chats.js';
import { registerOwnerListings } from './owner-listings.js';
import { registerMedia } from './media.js';
import { configuredMediaStorage, type MediaStorage } from './media-storage.js';
import { InvalidListingQuery, registerCatalog } from './catalog.js';
import { registerPortal } from './portal.js';
import { registerListingAi } from './listing-ai.js';
import { registerSearch } from './search.js';
import { registerSearchDialog } from './search-dialog.js';
import { registerPushSubscriptions } from './push-subscriptions.js';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyError } from 'fastify';

interface Options {
  checkDatabase: () => Promise<void>;
  prisma?: PrismaClient;
  draftOwner?: DevDraftOwner;
  oauth?: OAuthConfig;
  storage?: MediaStorage;
  logger?: boolean;
}

const errorResponse = {
  type: 'object',
  properties: {
    code: { type: 'string' },
    message: { type: 'string' },
    requestId: { type: 'string' },
    fields: {
      type: 'array',
      items: {
        type: 'object',
        properties: { path: { type: 'string' }, message: { type: 'string' } },
        required: ['path', 'message'],
      },
    },
  },
  required: ['code', 'message', 'requestId'],
  additionalProperties: false,
} as const;

function statusResponse(status: string) {
  return {
    type: 'object',
    properties: { status: { type: 'string', enum: [status] } },
    required: ['status'],
    additionalProperties: false,
  } as const;
}

export async function buildApp({
  checkDatabase,
  prisma,
  logger = true,
  draftOwner,
  oauth = readOAuthConfig({}),
  storage,
}: Options) {
  const app = Fastify({
    logger: logger && {
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        'res.headers["set-cookie"]',
      ],
      serializers: {
        req: (request: { method: string; url: string }) => ({
          method: request.method,
          url: request.url.split('?')[0],
        }),
      },
    },
  });

  await app.register(swagger, {
    openapi: { info: { title: 'La Moto API', version: '1.0.0' } },
  });

  app.addSchema({ ...errorResponse, $id: 'ApiError' });
  const db = prisma ?? new PrismaClient();
  if (!prisma) app.addHook('onClose', () => db.$disconnect());
  app.addHook('onRequest', async (request, reply) => {
    const route = request.routeOptions.url ?? '';
    const privateRoute =
      route.startsWith('/api/v1/auth/') ||
      route.startsWith('/api/v1/community/') ||
      route.startsWith('/api/v1/forum/') ||
      route === '/api/v1/me' ||
      route === '/api/v1/listings/:id/reports' ||
      route === '/api/v1/support' ||
      route === '/api/v1/ai/search' ||
      route === '/api/v1/event-submissions' ||
      route.startsWith('/api/v1/event-photos/') ||
      route.startsWith('/api/v1/me/') ||
      route.startsWith('/api/v1/listing-drafts');
    if (!privateRoute) return;
    reply.header('cache-control', 'private, no-store');
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
    const origin = request.headers.origin;
    const server = request.protocol + '://' + request.host;
    const localOrigin = URL.canParse(server) ? new URL(server).origin : undefined;
    const canonicalOnly =
      route === '/api/v1/me/map-presence/sos' && oauth.origin.startsWith('https://');
    const allowedOrigin =
      origin === oauth.origin ||
      (!canonicalOnly && (origin === undefined || origin === localOrigin));
    if (request.headers['sec-fetch-site'] === 'cross-site' || !allowedOrigin) {
      throw new DraftError(403, 'FORBIDDEN', 'Недопустимый источник запроса.');
    }
  });
  await registerChatLive(app, db, oauth.origin);
  registerSessionRoutes(app, db, {
    devLogin: Boolean(draftOwner),
    providers: Object.keys(oauth.providers),
  });
  registerOAuth(app, db, oauth);
  registerAnalytics(app, db, oauth.origin);
  registerCatalog(app, db);
  registerListingReports(app, db);
  registerSupport(app, db);
  registerPortal(app, db);
  registerSearch(app, db);
  const photoStorage = storage ?? configuredMediaStorage(process.env);
  if (!storage) app.addHook('onClose', async () => photoStorage.close?.());
  registerListingAi(app, db, photoStorage);
  registerSearchDialog(app, db);
  registerDrafts(app, db);
  registerOwnerListings(app, db);
  registerCommunityChat(app, db);
  registerForum(app, db);
  registerListingChats(app, db);
  registerPushSubscriptions(app, db);
  registerExchangeOffers(app, db);
  registerListingFavorites(app, db);
  registerMap(app, db);
  registerMapPlaces(app, db);
  await registerMedia(app, db, { storage: photoStorage });

  app.get(
    '/api/v1/health/live',
    {
      schema: { operationId: 'getLiveness', response: { 200: statusResponse('ok') } },
    },
    async () => ({ status: 'ok' }),
  );

  app.get(
    '/api/v1/health/ready',
    {
      schema: {
        operationId: 'getReadiness',
        response: { 200: statusResponse('ready'), 503: errorResponse },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      try {
        await checkDatabase();
        return { status: 'ready' };
      } catch {
        request.log.warn({ code: 'DATABASE_UNAVAILABLE' }, 'Readiness database probe failed');
        return reply.code(503).send({
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database is unavailable',
          requestId: request.id,
        });
      }
    },
  );

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      code: 'NOT_FOUND',
      message: 'Route not found',
      requestId: request.id,
    }),
  );
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof InvalidListingQuery) {
      return reply
        .code(400)
        .send({ code: 'INVALID_REQUEST', message: error.message, requestId: request.id });
    }
    if (error instanceof DraftError) {
      if (error.statusCode >= 500)
        request.log.warn(
          { code: error.code, route: request.routeOptions.url },
          'Operation unavailable',
        );
      return reply.code(error.statusCode).send({
        code: error.code,
        message: error.message,
        requestId: request.id,
        fields: error.fields,
      });
    }
    if (error.validation) {
      return reply.code(400).send({
        code: 'INVALID_REQUEST',
        message: 'Request validation failed',
        requestId: request.id,
        fields: error.validation.map((issue) => ({
          path: issue.instancePath || issue.params?.missingProperty || '',
          message: issue.message,
        })),
      });
    }
    const status = error.statusCode ?? 500;
    request.log.error(
      { status, code: error.code, route: request.routeOptions.url },
      'Request failed',
    );
    return reply.code(status).send({
      code: status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST',
      message: 'Request failed',
      requestId: request.id,
    });
  });
  app.get('/api/v1/openapi.json', { schema: { hide: true } }, async () => app.swagger());
  await registerAdmin(app, db, oauth.origin);
  await app.ready();
  return app;
}
