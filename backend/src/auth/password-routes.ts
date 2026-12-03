import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { DraftError } from '../drafts/access.js';
import {
  changeCredentials,
  type CredentialChange,
  createPasswordUser,
  loginEmail,
  passwordLimits,
  verifyPassword,
  type PasswordAccountInput,
} from './password.js';
import { bikeIcons } from './profile.js';
import { issueSession, requireSession, recentlyIssued } from './session.js';

function clientAddress(request: FastifyRequest) {
  const forwarded = request.headers['x-vercel-forwarded-for'];
  if (process.env.VERCEL === '1' && typeof forwarded === 'string' && isIP(forwarded))
    return forwarded;
  return request.ip;
}

async function countAttempt(db: PrismaClient, scope: string, value: string, limit: number) {
  const key = createHash('sha256')
    .update(scope + ':' + value)
    .digest('hex');
  // Reserve an attempt before scrypt. One atomic counter is shared by all API instances.
  const entries = await db.$queryRaw<{ attempts: number }[]>`
    INSERT INTO password_rate_limits (key, attempts, "expiresAt")
    VALUES (${key}, 1, now() + interval '15 minutes')
    ON CONFLICT (key) DO UPDATE SET attempts = password_rate_limits.attempts + 1
    WHERE password_rate_limits.attempts < ${limit}
    RETURNING attempts
  `;
  if (!entries.length)
    throw new DraftError(429, 'RATE_LIMITED', 'Слишком много попыток. Попробуйте через 15 минут.');
}

const profile = { $ref: 'SessionProfile#' };
const error = { $ref: 'ApiError#' };
const credentials = {
  email: { type: 'string', minLength: 1, maxLength: 254 },
  password: { type: 'string', minLength: 1, maxLength: passwordLimits.maxLength },
};

export function registerPasswordRoutes(app: FastifyInstance, db: PrismaClient) {
  app.post<{ Body: PasswordAccountInput }>(
    '/api/v1/auth/register',
    {
      bodyLimit: 4096,
      schema: {
        operationId: 'registerPasswordAccount',
        body: {
          type: 'object',
          required: ['email', 'password', 'nickname'],
          propertyNames: { enum: ['email', 'password', 'nickname', 'bikeIcon'] },
          additionalProperties: false,
          properties: {
            ...credentials,
            password: { type: 'string', ...passwordLimits },
            bikeIcon: { type: 'string', enum: bikeIcons },
            nickname: { type: 'string', minLength: 1, maxLength: 80 },
          },
        },
        response: { 201: profile, 400: error, 403: error, 409: error, 429: error },
      },
    },
    async (request, reply) => {
      await db.passwordRateLimit.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await countAttempt(db, 'register-ip', clientAddress(request), 15);
      reply.code(201);
      return issueSession(
        db,
        request,
        reply,
        (tx) => createPasswordUser(tx, request.body),
        'password',
      );
    },
  );

  app.post<{ Body: Pick<PasswordAccountInput, 'email' | 'password'> }>(
    '/api/v1/auth/login',
    {
      bodyLimit: 4096,
      schema: {
        operationId: 'loginWithPassword',
        body: {
          type: 'object',
          required: ['email', 'password'],
          propertyNames: { enum: ['email', 'password'] },
          additionalProperties: false,
          properties: credentials,
        },
        response: { 200: profile, 400: error, 401: error, 403: error, 429: error },
      },
    },
    async (request, reply) => {
      const email = loginEmail(request.body.email);
      await db.passwordRateLimit.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await countAttempt(db, 'login-ip', clientAddress(request), 60);
      await countAttempt(db, 'login-email', email, 12);
      return issueSession(
        db,
        request,
        reply,
        async (tx) => ({ id: await verifyPassword(tx, email, request.body.password) }),
        'password',
      );
    },
  );

  app.patch<{ Body: CredentialChange }>(
    '/api/v1/me/credentials',
    {
      bodyLimit: 4096,
      schema: {
        operationId: 'changeMyCredentials',
        body: {
          type: 'object',
          additionalProperties: false,
          propertyNames: { enum: ['email', 'newPassword', 'currentPassword'] },
          anyOf: [{ required: ['email'] }, { required: ['newPassword'] }],
          properties: {
            email: credentials.email,
            currentPassword: credentials.password,
            newPassword: { type: 'string', ...passwordLimits },
          },
        },
        response: {
          204: { type: 'null' },
          400: error,
          401: error,
          403: error,
          409: error,
          429: error,
        },
      },
    },
    async (req, reply) => {
      const session = await requireSession(db, req);
      await db.passwordRateLimit.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await countAttempt(db, 'change-credentials', session.userId, 12);
      await db.$transaction((tx) =>
        changeCredentials(
          tx,
          session.userId,
          session.id,
          req.body,
          session.provider !== 'password' && recentlyIssued(session.expiresAt),
        ),
      );
      return reply.code(204).send();
    },
  );
}
