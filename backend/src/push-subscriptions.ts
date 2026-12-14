import { createECDH, ECDH } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';

export function readPushConfig(env: NodeJS.ProcessEnv = process.env) {
  const subject = env.WEB_PUSH_SUBJECT?.trim();
  const publicKey = env.WEB_PUSH_PUBLIC_KEY?.trim();
  const privateKey = env.WEB_PUSH_PRIVATE_KEY?.trim();
  if (!subject || !publicKey || !privateKey) return null;
  try {
    const contact = new URL(subject);
    if (!['https:', 'mailto:'].includes(contact.protocol) || !contact.pathname) return null;
    const secret = Buffer.from(privateKey, 'base64url');
    if (secret.length !== 32 || secret.toString('base64url') !== privateKey) return null;
    const pair = createECDH('prime256v1');
    pair.setPrivateKey(secret);
    if (pair.getPublicKey().toString('base64url') !== publicKey) return null;
    return { subject, publicKey, privateKey };
  } catch {
    return null;
  }
}

// Only browser push services may receive outbound delivery requests from this API.
export function isPushEndpoint(value: string) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash)
    return false;
  return (
    url.hostname === 'fcm.googleapis.com' ||
    url.hostname.endsWith('.push.apple.com') ||
    url.hostname.endsWith('.push.services.mozilla.com') ||
    url.hostname.endsWith('.notify.windows.com')
  );
}

interface SubscriptionInput {
  endpoint: string;
  keys: { auth: string; p256dh: string };
}

function validEncryptionKeys({ auth, p256dh }: SubscriptionInput['keys']) {
  try {
    const secret = Buffer.from(auth, 'base64url');
    if (secret.length !== 16 || secret.toString('base64url') !== auth) return false;
    return (
      ECDH.convertKey(p256dh, 'prime256v1', 'base64url', 'base64url', 'uncompressed') === p256dh
    );
  } catch {
    return false;
  }
}

export function registerPushSubscriptions(app: FastifyInstance, db: PrismaClient) {
  const config = readPushConfig();
  const path = '/api/v1/me/push-subscription';
  const empty = { type: 'object', additionalProperties: false, properties: {} };
  const error = { $ref: 'ApiError#' };
  const errors = { 400: error, 401: error, 403: error };
  app.get(
    path,
    {
      schema: {
        operationId: 'getDevicePushSettings',
        response: {
          200: {
            type: 'object',
            required: ['publicKey', 'enabled'],
            properties: {
              publicKey: { anyOf: [{ type: 'string' }, { type: 'null' }] },
              enabled: { type: 'boolean' },
            },
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const session = await requireSession(db, request);
      const saved =
        config &&
        (await db.pushSubscription.findUnique({
          where: { sessionId: session.id },
          select: { sessionId: true },
        }));
      return { publicKey: config?.publicKey ?? null, enabled: Boolean(saved) };
    },
  );
  app.put<{ Body: SubscriptionInput }>(
    path,
    {
      schema: {
        operationId: 'enableDevicePush',
        body: {
          type: 'object',
          required: ['endpoint', 'keys'],
          additionalProperties: false,
          properties: {
            endpoint: { type: 'string', minLength: 1, maxLength: 2048 },
            expirationTime: { anyOf: [{ type: 'number' }, { type: 'null' }] },
            keys: {
              type: 'object',
              required: ['auth', 'p256dh'],
              additionalProperties: false,
              properties: {
                auth: { type: 'string', minLength: 22, maxLength: 22 },
                p256dh: { type: 'string', minLength: 87, maxLength: 87 },
              },
            },
          },
        },
        response: { 200: empty, ...errors, 409: error, 503: error },
      },
    },
    async (request) => {
      const session = await requireSession(db, request);
      if (!config) throw new DraftError(503, 'PUSH_UNAVAILABLE', 'Push-уведомления недоступны.');
      const { endpoint, keys } = request.body;
      if (!isPushEndpoint(endpoint) || !validEncryptionKeys(keys))
        throw new DraftError(400, 'INVALID_SUBSCRIPTION', 'Некорректная подписка.');
      try {
        await db.$transaction(async (tx) => {
          // A device can rebind after a cookie expires. Require its existing encryption
          // credentials before moving an endpoint that belonged to another session.
          await tx.pushSubscription.deleteMany({
            where: { endpoint, ...keys, sessionId: { not: session.id } },
          });
          await tx.pushSubscription.upsert({
            where: { sessionId: session.id },
            create: { sessionId: session.id, endpoint, ...keys },
            update: { endpoint, ...keys },
          });
        });
      } catch (reason) {
        if (reason instanceof Prisma.PrismaClientKnownRequestError && reason.code === 'P2002')
          throw new DraftError(409, 'PUSH_SUBSCRIPTION_CONFLICT', 'Обновите подписку устройства.');
        throw reason;
      }
      return {};
    },
  );
  app.delete(
    path,
    {
      schema: { operationId: 'disableDevicePush', response: { 200: empty, ...errors } },
    },
    async (request) => {
      const session = await requireSession(db, request);
      await db.pushSubscription.deleteMany({ where: { sessionId: session.id } });
      return {};
    },
  );
}
