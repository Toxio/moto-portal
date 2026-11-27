import { randomBytes } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { issueSession } from './session.js';
import {
  authorizationUrl,
  exchangeIdentity,
  providers,
  redirectUri,
  sha256,
  type OAuthConfig,
  type Provider,
} from './oauth-providers.js';

export { readOAuthConfig, type OAuthConfig } from './oauth-providers.js';

const ttl = 10 * 60;
const base = '/api/v1/auth';
const params = {
  type: 'object',
  required: ['provider'],
  properties: { provider: { type: 'string', enum: providers } },
};
const text = { type: 'string', maxLength: 2048 };

function browserToken(request: FastifyRequest) {
  return request.headers.cookie?.match(/(?:^|;\s*)la_moto_login=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1];
}

function returnUrl(origin: string, path?: string) {
  const home = new URL('/', origin);
  if (
    !path?.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    !URL.canParse(path, origin)
  )
    return home;
  const resolved = new URL(path, origin);
  return resolved.origin === origin && !/^\/api(?:\/|$)/.test(resolved.pathname) ? resolved : home;
}

async function findOrCreateUser(
  db: PrismaClient,
  provider: Provider,
  subject: string,
  nickname: string,
) {
  const where = { provider_subject: { provider, subject } };
  try {
    const identity = await db.externalIdentity.upsert({
      where,
      create: { provider, subject, user: { create: { nickname } } },
      update: {},
      select: { userId: true },
    });
    return identity.userId;
  } catch (err) {
    // Two callbacks for a first-time user may race the nested create.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') throw err;
    return (await db.externalIdentity.findUniqueOrThrow({ where })).userId;
  }
}

export function registerOAuth(app: FastifyInstance, db: PrismaClient, config: OAuthConfig) {
  app.get<{ Params: { provider: Provider }; Querystring: { returnTo?: string } }>(
    base + '/:provider/start',
    {
      schema: {
        operationId: 'startProviderLogin',
        params,
        querystring: { type: 'object', properties: { returnTo: text } },
        response: { 404: { $ref: 'ApiError#' } },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
      const { provider } = request.params;
      const credentials = config.providers[provider];
      if (!credentials)
        return reply.code(404).send({
          code: 'PROVIDER_DISABLED',
          message: 'Способ входа не настроен.',
          requestId: request.id,
        });
      const state = randomBytes(32).toString('base64url');
      const browser = browserToken(request) ?? randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const target = returnUrl(config.origin, request.query.returnTo);
      await db.$transaction([
        db.oAuthAttempt.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
        db.oAuthAttempt.create({
          data: {
            stateHash: sha256(state),
            browserHash: sha256(browser),
            provider,
            verifier,
            returnTo: target.pathname + target.search + target.hash,
            expiresAt: new Date(Date.now() + ttl * 1000),
          },
        }),
      ]);
      reply.header(
        'set-cookie',
        'la_moto_login=' +
          browser +
          '; Path=' +
          base +
          '; Max-Age=' +
          ttl +
          '; HttpOnly; SameSite=Lax' +
          (config.origin.startsWith('https:') ? '; Secure' : ''),
      );
      return reply.redirect(
        authorizationUrl(
          provider,
          credentials.clientId,
          redirectUri(config.origin, provider),
          state,
          verifier,
        ),
      );
    },
  );
  app.get<{
    Params: { provider: Provider };
    Querystring: { code?: string; state?: string; error?: string };
  }>(
    base + '/:provider/callback',
    {
      schema: {
        operationId: 'finishProviderLogin',
        params,
        querystring: {
          type: 'object',
          properties: { code: text, state: { type: 'string', maxLength: 100 }, error: text },
        },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
      const { provider } = request.params;
      const { state, code, error } = request.query;
      const credentials = config.providers[provider];
      const browser = browserToken(request);
      if (!credentials) return reply.redirect('/?authError=expired');
      const expired = returnUrl(config.origin, '/?authError=expired');
      if (!state || !browser) return reply.redirect(expired.href);
      // Consume the attempt once, only in the browser that initiated it.
      const [attempt] = await db.$queryRaw<{ verifier: string; returnTo: string }[]>`
        DELETE FROM oauth_attempts
        WHERE "stateHash" = ${sha256(state)} AND "browserHash" = ${sha256(browser)}
          AND provider = ${provider} AND "expiresAt" > now()
        RETURNING verifier, "returnTo"
      `;
      if (!attempt) return reply.redirect(expired.href);
      const target = returnUrl(config.origin, attempt.returnTo);
      if (error || !code)
        target.searchParams.set('authError', error === 'access_denied' ? 'cancelled' : 'failed');
      else {
        try {
          const { subject, name } = await exchangeIdentity(
            provider,
            credentials,
            redirectUri(config.origin, provider),
            code,
            attempt.verifier,
          );
          const userId = await findOrCreateUser(db, provider, subject, name);
          await issueSession(db, request, reply, userId, provider);
        } catch {
          request.log.warn({ provider }, 'Provider login failed');
          target.searchParams.set('authError', 'failed');
        }
      }
      return reply.redirect(target.href);
    },
  );
}
