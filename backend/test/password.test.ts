import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { connectDatabase } from '../src/database.js';

describe.skipIf(!process.env.TEST_DATABASE_URL)('password accounts with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>;
  let app: FastifyInstance;
  const email = `rider-${randomUUID()}@example.test`;
  const password = '  Уникальный пароль 42  ';
  const remoteAddress = 'fd00::' + randomUUID().slice(0, 4);
  const nickname = 'Райдер';
  const register = '/api/v1/auth/register';
  const login = '/api/v1/auth/login';
  const throttleKey = (scope: string, value: string) =>
    createHash('sha256')
      .update(scope + ':' + value)
      .digest('hex');

  beforeAll(async () => {
    db = connectDatabase(process.env.TEST_DATABASE_URL!);
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
  });
  afterAll(async () => {
    const keys = [
      throttleKey('register-ip', remoteAddress),
      throttleKey('login-ip', remoteAddress),
      throttleKey('login-email', email),
      throttleKey('login-email', 'missing-' + email),
    ];
    await db?.prisma.passwordRateLimit.deleteMany({ where: { key: { in: keys } } });
    await db?.prisma.user.deleteMany({ where: { email } });
    await app?.close();
    await db?.prisma.$disconnect();
  });

  const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, payload, headers, remoteAddress });

  it('validates account fields and origin, and rejects caller-supplied privileges', async () => {
    const body = { email, password, nickname };
    for (const invalid of [
      { ...body, role: 'admin' },
      { ...body, bikeIcon: 'unknown' },
      { ...body, bikeIcon: 'night-marshal' },
      { ...body, nickname: '   ' },
      { ...body, email: 'bad address' },
      { ...body, password: 'tiny' },
    ]) {
      const result = await post(register, invalid);
      expect(result.statusCode).toBe(400);
      expect(result.cookies).toHaveLength(0);
    }
    expect((await post(register, body, { origin: 'https://other.example' })).statusCode).toBe(403);
    expect(await db.prisma.user.count({ where: { email } })).toBe(0);
  });

  it('creates one account during racing signups, verifies passwords and rotates the session', async () => {
    const results = await Promise.all([
      post(register, { email, nickname, password, bikeIcon: '🏁' }),
      post(register, { email: email.toUpperCase(), nickname, password, bikeIcon: '🏁' }),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.statusCode === 409)?.json().code).toBe('EMAIL_TAKEN');
    const first = results.find((r) => r.statusCode === 201)!;
    expect(first.json().user).toMatchObject({
      nickname,
      email,
      role: 'user',
      provider: 'password',
      bikeIcon: '🏁',
    });
    const stored = await db.prisma.passwordCredential.findUniqueOrThrow({ where: { email } });
    expect(stored.passwordHash).toMatch(/^scrypt-v1\$/);
    expect(stored.passwordHash).not.toContain(password);
    expect(first.body).not.toContain(stored.passwordHash);
    expect(await db.prisma.user.count({ where: { email } })).toBe(1);

    const invalid = await post(login, { email, password: password.trim() });
    const missing = await post(login, { email: 'missing-' + email, password });
    expect([invalid.statusCode, missing.statusCode]).toEqual([401, 401]);
    expect(invalid.json().code).toBe('INVALID_CREDENTIALS');
    expect(invalid.json().message).toBe(missing.json().message);

    const prior = first.cookies[0];
    const cookie = prior.name + '=' + prior.value;
    const signedIn = await post(login, { email: email.toUpperCase(), password }, { cookie });
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.cookies[0]).toMatchObject({
      name: 'la_moto_account',
      path: '/',
      httpOnly: true,
    });
    expect(signedIn.cookies[0].value).not.toBe(prior.value);
    expect(signedIn.json().user.id).toBe(stored.userId);
    expect((await app.inject({ url: '/api/v1/me', headers: { cookie } })).json().user).toBeNull();
    const headers = { cookie: signedIn.cookies[0].name + '=' + signedIn.cookies[0].value };
    expect((await app.inject({ url: '/api/v1/me', headers })).json()).toEqual(signedIn.json());
    expect(
      (await app.inject({ url: '/admin/api/resources/User/actions/list', headers })).statusCode,
    ).toBe(403);
  });

  it('enforces the shared login limit before password verification and releases expired buckets', async () => {
    const key = throttleKey('login-email', email);
    const data = { attempts: 12, expiresAt: new Date(Date.now() + 60_000) };
    await db.prisma.passwordRateLimit.upsert({
      where: { key },
      create: { key, ...data },
      update: data,
    });
    const limited = await post(login, { email: email.toUpperCase(), password: 'invalid' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().code).toBe('RATE_LIMITED');
    await db.prisma.passwordRateLimit.update({ where: { key }, data: { expiresAt: new Date(0) } });
    expect((await post(login, { email, password: 'invalid' })).statusCode).toBe(401);
  });
});
