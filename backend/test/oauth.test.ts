import { randomUUID } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { readOAuthConfig, type Provider } from '../src/auth/oauth-providers.js';
import { connectDatabase } from '../src/database.js';

const origin = 'https://lamoto.example';
const oauth = readOAuthConfig({
  APP_ORIGIN: origin,
  GOOGLE_CLIENT_ID: 'google-id',
  GOOGLE_CLIENT_SECRET: 'fixture',
  TELEGRAM_CLIENT_ID: 'telegram-id',
  TELEGRAM_CLIENT_SECRET: 'fixture',
  FACEBOOK_CLIENT_ID: 'facebook-id',
  FACEBOOK_CLIENT_SECRET: 'fixture',
});

it('requires complete credentials and a fixed callback origin for configured providers', () => {
  expect(readOAuthConfig({}).providers).toEqual({});
  expect(() => readOAuthConfig({ GOOGLE_CLIENT_ID: 'google-id' })).toThrow();
  expect(() =>
    readOAuthConfig({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }),
  ).toThrow();
  expect(() => readOAuthConfig({ APP_ORIGIN: 'http://lamoto.example' })).toThrow();
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('provider callbacks with PostgreSQL', () => {
  const subject = randomUUID();
  let db: ReturnType<typeof connectDatabase>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let keys: Awaited<ReturnType<typeof generateKeyPair>>;
  const userIds = new Set<string>();
  beforeAll(async () => {
    db = connectDatabase(process.env.TEST_DATABASE_URL!);
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false, oauth });
    keys = await generateKeyPair('RS256');
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [...userIds] } } });
    await app.close();
    await db.prisma.$disconnect();
  });

  async function start(provider: Provider, returnTo = '/profile') {
    const reply = await app.inject({
      url: '/api/v1/auth/' + provider + '/start',
      query: { returnTo },
    });
    expect(reply.statusCode, reply.body).toBe(302);
    const url = new URL(reply.headers.location!);
    const cookie = reply.cookies[0];
    expect(cookie.httpOnly && cookie.secure).toBe(true);
    const callback = (code: string, browserCookie = cookie.name + '=' + cookie.value) =>
      app.inject({
        url: '/api/v1/auth/' + provider + '/callback',
        headers: { cookie: browserCookie },
        query: { code, state: url.searchParams.get('state')! },
      });
    return { url, callback };
  }

  async function assertSession(reply: LightMyRequestResponse, provider: Provider) {
    expect(reply.headers.location).toBe(origin + '/profile');
    const session = await app.inject({
      url: '/api/v1/me',
      headers: { cookie: reply.cookies.map((c) => c.name + '=' + c.value).join('; ') },
    });
    const { user } = session.json();
    expect(user).toMatchObject({ provider, nickname: 'Rider', role: 'user' });
    userIds.add(user.id);
    return user.id as string;
  }

  it.each(['google', 'telegram'] as const)(
    'verifies signed %s identity, binds the callback to one browser and consumes it once',
    async (provider) => {
      const publicKey = {
        ...(await exportJWK(keys.publicKey)),
        kid: 'fixture',
        alg: 'RS256',
        use: 'sig',
      };
      let nonce = '';
      const issuer =
        provider === 'google' ? 'https://accounts.google.com' : 'https://oauth.telegram.org';
      let invalidAudience = false;
      let challenge = '';
      vi.stubGlobal('fetch', async (input: RequestInfo | URL, options?: RequestInit) => {
        if (String(input).includes('/certs') || String(input).includes('jwks.json'))
          return Response.json({ keys: [publicKey] });
        expect(options?.body).toBeInstanceOf(URLSearchParams);
        const form = options!.body as URLSearchParams;
        expect(form.get('redirect_uri')).toBe(origin + '/api/v1/auth/' + provider + '/callback');
        const verifier = form.get('code_verifier')!;
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
        expect(Buffer.from(digest).toString('base64url')).toBe(challenge);
        if (provider === 'telegram')
          expect((options?.headers as Record<string, string>).Authorization).toMatch(/^Basic /);
        const idToken = await new SignJWT({ name: 'Rider', nonce })
          .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
          .setSubject(subject)
          .setIssuedAt()
          .setIssuer(issuer)
          .setAudience(invalidAudience ? 'another-app' : provider + '-id')
          .setExpirationTime('5m')
          .sign(keys.privateKey);
        return Response.json({ id_token: idToken });
      });
      async function attempt() {
        const flow = await start(provider);
        nonce = flow.url.searchParams.get('nonce') ?? '';
        challenge = flow.url.searchParams.get('code_challenge')!;
        return flow;
      }
      const flow = await attempt();
      expect((await flow.callback('code', '')).headers.location).toBe(
        origin + '/?authError=expired',
      );
      const user = await assertSession(await flow.callback('code'), provider);
      expect((await flow.callback('code')).headers.location).toBe(origin + '/?authError=expired');
      expect(await assertSession(await (await attempt()).callback('again'), provider)).toBe(user);
      invalidAudience = true;
      const invalid = await (await attempt()).callback('another');
      expect(invalid.headers.location).toBe(origin + '/profile?authError=failed');
      expect(invalid.cookies).toHaveLength(0);
    },
  );

  it('uses the app-scoped Facebook ID and rejects tokens issued for another app', async () => {
    let expectedApp = true;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/oauth/access_token'))
        return Response.json({ access_token: 'test-user-token' });
      if (url.pathname.endsWith('/debug_token'))
        return Response.json({
          data: {
            is_valid: true,
            type: 'USER',
            app_id: expectedApp ? 'facebook-id' : 'other',
            user_id: subject,
          },
        });
      expect(url.pathname).toMatch(/\/me$/);
      return Response.json({ id: subject, name: 'Rider' });
    });
    await assertSession(await (await start('facebook')).callback('code'), 'facebook');
    expectedApp = false;
    const rejected = await (await start('facebook', '//external.example')).callback('other-code');
    expect(rejected.headers.location).toBe(origin + '/?authError=failed');
    expect(rejected.cookies).toHaveLength(0);
  });
});
