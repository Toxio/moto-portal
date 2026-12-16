import * as mail from '../src/auth/registration-mail.js';
import { randomUUID, createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { buildApp } from '../src/app.js';
import { connectDatabase } from '../src/database.js';

describe.skipIf(!process.env.TEST_DATABASE_URL)('profile settings with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>, app: FastifyInstance;
  const ids: string[] = [];
  beforeAll(async () => {
    db = connectDatabase(process.env.TEST_DATABASE_URL!);
    app = await buildApp({ prisma: db.prisma, checkDatabase: db.check, logger: false });
  });
  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app.close();
    await db.prisma.$disconnect();
  });
  const freshEmail = () => randomUUID() + '@example.invalid';
  async function account() {
    const email = freshEmail(),
      password = randomUUID();
    const sender = vi.spyOn(mail, 'sendRegistrationCode').mockResolvedValue();
    let verification;
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register/code', payload: { email }, remoteAddress: 'fd02::' + randomUUID().slice(0, 4) });
      expect(response.statusCode).toBe(200);
      verification = { challenge: response.json().challenge, code: sender.mock.calls[0][1] };
    } finally { sender.mockRestore(); }
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email, password, nickname: 'Тест', ...verification },
      remoteAddress: 'fd01::' + randomUUID().slice(0, 4),
    });
    expect(r.statusCode, r.body).toBe(201);
    const { user, csrfToken } = r.json();
    ids.push(user.id);
    return {
      email,
      password,
      id: user.id,
      headers: { cookie: 'la_moto_account=' + r.cookies[0].value, 'x-csrf-token': csrfToken },
    };
  }
  it('saves the trimmed profile nickname across requests and rejects blank names', async () => {
    const owner = await account();
    const patch = (nickname: string) => app.inject({ method: 'PATCH', url: '/api/v1/me', headers: owner.headers, payload: {nickname} });
    expect((await patch('  Rider  ')).json().user.nickname).toBe('Rider');
    expect((await patch('   ')).statusCode).toBe(400);
    expect((await patch('a'.repeat(81))).statusCode).toBe(400);
    expect((await app.inject({url:'/api/v1/me', headers:owner.headers})).json().user.nickname).toBe('Rider');
  });
  it('changes login email and password atomically, rejects conflicts, revokes other sessions', async () => {
    const owner = await account(),
      other = await account();
    const login = (email: string, password: string) =>
      app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } });
    const otherSession = await login(owner.email, owner.password);
    const patch = (payload: object) =>
      app.inject({
        method: 'PATCH',
        url: '/api/v1/me/credentials',
        headers: owner.headers,
        payload,
      });
    const email = freshEmail(),
      newPassword = randomUUID();
    expect((await patch({ email, currentPassword: 'wrong' })).statusCode).toBe(403);
    expect(
      (await patch({ email: other.email, newPassword, currentPassword: owner.password }))
        .statusCode,
    ).toBe(409);
    expect((await patch({ email, currentPassword: owner.password })).statusCode).toBe(204);
    expect((await login(owner.email, owner.password)).statusCode).toBe(401);
    expect((await patch({ newPassword, currentPassword: owner.password })).statusCode).toBe(204);
    expect((await login(email, owner.password)).statusCode).toBe(401);
    expect((await login(email, newPassword)).json().user).toMatchObject({
      id: owner.id,
      email,
      loginEmail: email,
    });
    expect(
      (
        await app.inject({
          url: '/api/v1/me',
          headers: { cookie: 'la_moto_account=' + otherSession.cookies[0].value },
        })
      ).json().user,
    ).toBeNull();
  });
  it('allows a recently signed-in external user to add a password to the same account', async () => {
    const owner = await account();
    await db.prisma.passwordCredential.delete({ where: { userId: owner.id } });
    const sessionId = createHash('sha256').update(owner.headers.cookie.split('=')[1]).digest('hex');
    await db.prisma.session.update({
      where: { id: sessionId },
      data: { provider: 'google', expiresAt: new Date(Date.now() + 3600_000) },
    });
    const patch = () =>
      app.inject({
        method: 'PATCH',
        url: '/api/v1/me/credentials',
        headers: owner.headers,
        payload: { email: owner.email, newPassword: owner.password },
      });
    expect((await patch()).json().code).toBe('REAUTH_REQUIRED');
    await db.prisma.session.update({
      where: { id: sessionId },
      data: { expiresAt: new Date(Date.now() + 30 * 86400_000) },
    });
    expect((await patch()).statusCode).toBe(204);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { email: owner.email, password: owner.password },
        })
      ).json().user.id,
    ).toBe(owner.id);
  });
  it('serves a validated avatar to its owner and only exposes it on a visible opted-in marker', async () => {
    const { id, headers } = await account();
    const avatar = '/api/v1/me/avatar',
      me = '/api/v1/me';
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#de1320' },
    })
      .png()
      .toBuffer();
    const upload = (payload: Buffer, nickname?: string) =>
      app.inject({
        method: 'PUT',
        url: avatar + (nickname ? "?" + new URLSearchParams({nickname}) : ""),
        headers: { ...headers, 'content-type': 'image/png' },
        payload,
      });
    expect((await upload(Buffer.from('not an image'), 'Rejected')).statusCode).toBe(400);
    expect((await app.inject({url:me,headers})).json().user.nickname).toBe('Тест');
    expect((await upload(png,'Road Rider')).statusCode).toBe(204);
    expect((await app.inject({url:me,headers})).json().user.nickname).toBe('Road Rider');
    const url = (await app.inject({ url: me, headers })).json().user.avatarUrl;
    expect((await app.inject({ url, headers })).headers['content-type']).toContain('image/webp');
    expect((await app.inject(url)).statusCode).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: me + '/map-presence',
          headers,
          payload: {
            consent: true,
            region: 'Киев и область',
            lat: 50,
            lng: 30,
            kmToday: 0,
            bikeType: 'Honda CB',
          },
        })
      ).statusCode,
    ).toBe(200);
    const marker = async () =>
      (await app.inject('/api/v1/map/bikers?riderId=' + id)).json().items[0];
    expect((await marker()).avatarUrl).toBeNull();
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: me,
          headers,
          payload: { bikeIcon: 'motocross', useAvatarOnMap: true },
        })
      ).statusCode,
    ).toBe(200);
    expect(await marker()).toMatchObject({
      bikeIcon: 'motocross',
      avatarUrl: url,
      bikeType: 'Honda CB',
    });
    expect((await app.inject(url)).statusCode).toBe(200);
    expect((await upload(png)).statusCode).toBe(204);
    const replacement = (await marker()).avatarUrl;
    expect(replacement).not.toBe(url);
    expect((await app.inject(url)).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'DELETE', url: me + '/map-presence', headers })).statusCode,
    ).toBe(204);
    expect((await app.inject(replacement)).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: avatar + '?nickname=Road', headers })).statusCode).toBe(204);
    expect((await app.inject({ url: me, headers })).json().user).toMatchObject({
      nickname: 'Road',
      avatarUrl: null,
      useAvatarOnMap: false,
    });
  });
});
