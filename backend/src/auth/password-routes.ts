import { consumeRegistrationCode, requestRegistrationCode } from './registration-code.js';
import { countAttempt, clientAddress } from '../rate-limit.js';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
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

const profile = { $ref: 'SessionProfile#' };
const error = { $ref: 'ApiError#' };
const credentials = {
  email: { type: 'string', minLength: 1, maxLength: 254 },
  password: { type: 'string', minLength: 1, maxLength: passwordLimits.maxLength },
};

export function registerPasswordRoutes(app: FastifyInstance, db: PrismaClient) {
  app.post<{ Body: { email: string } }>(
    '/api/v1/auth/register/code',
    {
      bodyLimit: 1024,
      schema: {
        operationId: 'requestRegistrationCode',
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['email'],
          properties: { email: credentials.email },
        },
        response: {
          200: {
            type: 'object',
            required: ['challenge'],
            properties: { challenge: { type: 'string' } },
          },
          400: error,
          403: error,
          409: error,
          429: error,
          503: error,
        },
      },
    },
    async (request, reply) => {
      const email = loginEmail(request.body.email);
      await db.passwordRateLimit.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await countAttempt(db, 'registration-mail-ip', clientAddress(request), 15);
      await countAttempt(db, 'registration-mail-email', email, 3);
      reply.header('Cache-Control', 'no-store');
      return requestRegistrationCode(
        db,
        email,
        /^ru/i.test(request.headers['accept-language'] ?? ''),
      );
    },
  );

  app.post<{ Body: PasswordAccountInput & { challenge: string; code: string } }>(
    '/api/v1/auth/register',
    {
      bodyLimit: 4096,
      schema: {
        operationId: 'registerPasswordAccount',
        body: {
          type: 'object',
          required: ['email', 'password', 'nickname', 'challenge', 'code'],
          propertyNames: {
            enum: ['email', 'password', 'nickname', 'bikeIcon', 'challenge', 'code'],
          },
          additionalProperties: false,
          properties: {
            ...credentials,
            challenge: { type: 'string', pattern: '^[a-f0-9]{64}$' },
            code: { type: 'string', pattern: '^[0-9]{6}$' },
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
      await countAttempt(db, 'registration-code', request.body.challenge, 5);
      reply.code(201);
      return issueSession(
        db,
        request,
        reply,
        async (tx) => {
          await consumeRegistrationCode(
            tx,
            loginEmail(request.body.email),
            request.body.challenge,
            request.body.code,
          );
          return createPasswordUser(tx, request.body);
        },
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
