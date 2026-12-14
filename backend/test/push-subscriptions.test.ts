import { createECDH, createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';
import { isPushEndpoint, readPushConfig } from '../src/push-subscriptions.js';

function keyPair() {
  const keys = createECDH('prime256v1');
  keys.generateKeys();
  return {
    publicKey: keys.getPublicKey().toString('base64url'),
    privateKey: Buffer.from(keys.getPrivateKey('hex').padStart(64, '0'), 'hex').toString(
      'base64url',
    ),
  };
}

it('enables push only with a matching key pair and a VAPID contact', () => {
  const { publicKey, privateKey } = keyPair();
  const env = {
    WEB_PUSH_PUBLIC_KEY: publicKey,
    WEB_PUSH_PRIVATE_KEY: privateKey,
    WEB_PUSH_SUBJECT: 'mailto:push@example.test',
  };
  expect(readPushConfig(env)).toEqual({ subject: env.WEB_PUSH_SUBJECT, publicKey, privateKey });
  expect(readPushConfig({ ...env, WEB_PUSH_PRIVATE_KEY: keyPair().privateKey })).toBe(null);
  expect(readPushConfig({ WEB_PUSH_SUBJECT: env.WEB_PUSH_SUBJECT })).toBe(null);
});

it('limits encrypted delivery to supported browser push services', () => {
  for (const host of [
    'fcm.googleapis.com',
    'web.push.apple.com',
    'updates.push.services.mozilla.com',
    'wns2-bl2p.notify.windows.com',
  ])
    expect(isPushEndpoint('https://' + host + '/push/subscription')).toBe(true);
  for (const value of [
    'https://localhost/subscribe',
    'http://fcm.googleapis.com/push',
    'https://fcm.googleapis.com.example.test/push',
    'https://web.push.apple.com:444/',
    'https://device@web.push.apple.com/push',
  ])
    expect(isPushEndpoint(value)).toBe(false);
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('private push subscriptions', () => {
  let db: ReturnType<typeof connectDatabase>, app: Awaited<ReturnType<typeof buildApp>>;
  const users: string[] = [];
  const path = '/api/v1/me/push-subscription';
  const vapid = keyPair();
  beforeAll(async () => {
    vi.stubEnv('WEB_PUSH_SUBJECT', 'mailto:push@example.test');
    vi.stubEnv('WEB_PUSH_PUBLIC_KEY', vapid.publicKey);
    vi.stubEnv('WEB_PUSH_PRIVATE_KEY', vapid.privateKey);
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
    await db.prisma.$disconnect();
  });
  async function actor() {
    const token = randomBytes(32).toString('hex');
    const user = await db.prisma.user.create({
      data: {
        nickname: 'Push',
        sessions: {
          create: {
            id: createHash('sha256').update(token).digest('hex'),
            provider: 'password',
            expiresAt: new Date(Date.now() + 600000),
          },
        },
      },
    });
    users.push(user.id);
    return {
      cookie: 'la_moto_account=' + token,
      'x-csrf-token': createHash('sha256')
        .update('csrf:' + token)
        .digest('hex'),
    };
  }
  it('scopes opt-in and opt-out to a session, supports rotation and cleans up on logout', async () => {
    const a = await actor(),
      b = await actor();
    const endpoint = 'https://web.push.apple.com/' + randomBytes(24).toString('hex');
    const subscription = {
      endpoint,
      keys: { p256dh: keyPair().publicKey, auth: randomBytes(16).toString('base64url') },
      expirationTime: null,
    };
    const register = (headers = a, body = subscription) =>
      app.inject({ method: 'PUT', url: path, headers, payload: body });
    const status = async (headers = a) => (await app.inject({ url: path, headers })).json();
    expect((await app.inject({ url: path })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          url: path,
          method: 'PUT',
          headers: { cookie: a.cookie },
          payload: subscription,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await register(a, { ...subscription, endpoint: 'https://example.test/' })).statusCode,
    ).toBe(400);
    expect(
      (
        await register(a, {
          ...subscription,
          keys: { ...subscription.keys, p256dh: 'A'.repeat(87) },
        })
      ).statusCode,
    ).toBe(400);
    expect(await status()).toEqual({ publicKey: vapid.publicKey, enabled: false });
    expect((await register()).statusCode).toBe(200);
    expect((await register()).statusCode).toBe(200);
    expect((await status()).enabled).toBe(true);
    expect((await status(b)).enabled).toBe(false);
    expect(
      (
        await register(b, {
          ...subscription,
          keys: { ...subscription.keys, auth: randomBytes(16).toString('base64url') },
        })
      ).statusCode,
    ).toBe(409);
    expect((await app.inject({ url: path, method: 'DELETE', headers: b })).statusCode).toBe(200);
    expect((await status()).enabled).toBe(true);
    expect((await register(b)).statusCode).toBe(200);
    expect((await status()).enabled).toBe(false);
    expect((await status(b)).enabled).toBe(true);
    expect((await app.inject({ url: path, method: 'DELETE', headers: b })).statusCode).toBe(200);
    expect((await status(b)).enabled).toBe(false);
    expect((await register()).statusCode).toBe(200);
    expect(
      (await app.inject({ url: '/api/v1/auth/logout', method: 'POST', headers: a })).statusCode,
    ).toBe(204);
    expect(await db.prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
  });
});
