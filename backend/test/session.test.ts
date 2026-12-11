import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

const me = '/api/v1/me';
const dev = '/api/v1/auth/dev';
const guest = { user: null, csrfToken: null };

describe.skipIf(!process.env.TEST_DATABASE_URL)('local account sessions with PostgreSQL', () => {
  let db: ReturnType<typeof connectDatabase>;
  let app: FastifyInstance;
  let closed: FastifyInstance;
  const sessions: string[] = [];

  beforeAll(async () => {
    db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    const options = { prisma: db.prisma, checkDatabase: db.check, logger: false };
    app = await buildApp({ ...options, draftOwner: 'dev-a' });
    closed = await buildApp(options);
  });
  afterAll(async () => {
    await db?.prisma.session.deleteMany({ where: { id: { in: sessions } } });
    await app?.close();
    await closed?.close();
    await db?.prisma.$disconnect();
  });

  async function login(persona: 'dev-a' | 'dev-b' | 'dev-admin', priorCookie?: string) {
    const reply = await app.inject({
      method: 'POST',
      url: dev,
      headers: priorCookie ? { cookie: priorCookie } : {},
      payload: { persona },
    });
    expect(reply.statusCode, reply.body).toBe(200);
    const [issued] = reply.cookies;
    expect(issued.httpOnly).toBe(true);
    expect(issued.sameSite?.toLowerCase()).toBe('lax');
    const id = createHash('sha256').update(issued.value).digest('hex');
    sessions.push(id);
    expect(await db.prisma.session.findUnique({ where: { id } })).toMatchObject({
      userId: persona,
    });
    return { state: reply.json(), cookie: issued.name + '=' + issued.value, id };
  }

  it('issues an explicit session, restricts development logins to loopback, and rotates tokens', async () => {
    expect((await app.inject(me)).json()).toEqual(guest);
    expect((await app.inject('/api/v1/auth/providers')).json().devLogin).toBe(true);
    expect((await closed.inject('/api/v1/auth/providers')).json().devLogin).toBe(false);
    const local = { method: 'POST', url: dev, payload: { persona: 'dev-a' } } as const;
    expect((await closed.inject(local)).statusCode).toBe(404);
    expect((await app.inject({ ...local, headers: { host: 'public.example' } })).statusCode).toBe(
      404,
    );
    expect(
      (await app.inject({ ...local, headers: { origin: 'https://foreign.example' } })).statusCode,
    ).toBe(403);
    const a = await login('dev-a');
    expect(a.state.user).toMatchObject({ id: 'dev-a', provider: 'dev', role: 'user' });
    const headers = { cookie: a.cookie };
    const profile = await app.inject({ url: me, headers });
    expect(profile.json()).toEqual(a.state);
    expect(profile.headers['cache-control']).toContain('no-store');
    expect((await closed.inject({ url: me, headers })).json()).toEqual(guest);
    const b = await login('dev-b', a.cookie);
    expect((await app.inject({ url: me, headers })).json()).toEqual(guest);
    expect(b.state.user.id).toBe('dev-b');
    expect(b.state.csrfToken).not.toBe(a.state.csrfToken);
    const ending = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: b.cookie, 'x-csrf-token': b.state.csrfToken },
    });
    expect(ending.statusCode).toBe(204);
    expect((await app.inject({ url: me, headers: { cookie: b.cookie } })).json()).toEqual(guest);
  });

  it('offers one administrator login on loopback and retires both former staff logins', async () => {
    for (const persona of ['dev-support', 'dev-editor']) {
      const retired = await app.inject({ method: 'POST', url: dev, payload: { persona } });
      expect(retired.statusCode).toBe(400);
      expect(retired.cookies).toHaveLength(0);
    }
    const admin = await login('dev-admin');
    expect(admin.state.user).toMatchObject({ id: 'dev-admin', role: 'admin' });
    const url = '/admin/api/resources/User/actions/list';
    const headers = { cookie: admin.cookie };
    expect((await app.inject({ url, headers })).statusCode).toBe(200);
    expect((await closed.inject({ url, headers })).statusCode).toBe(401);
  });

  it('reserves the Night Marshal map icon for administrators', async () => {
    for (const persona of ['dev-a', 'dev-admin'] as const) {
      const { cookie, state } = await login(persona);
      try {
        const response = await app.inject({
          method: 'PATCH',
          url: me,
          headers: { cookie, 'x-csrf-token': state.csrfToken },
          payload: { bikeIcon: 'night-marshal' },
        });
        expect(response.statusCode).toBe(persona === 'dev-admin' ? 200 : 403);
        if (persona === 'dev-admin') expect(response.json().user.bikeIcon).toBe('night-marshal');
      } finally {
        await db.prisma.user.update({
          where: { id: persona },
          data: { bikeIcon: state.user.bikeIcon },
        });
      }
    }
  });

  it('upgrades an existing API cookie on /me without extending its session', async () => {
    const { cookie, id } = await login('dev-a');
    const oldCookie = cookie.replace('la_moto_account=', 'la_moto_session=');
    const expiresAt = new Date(Date.now() + 60_000);
    await db.prisma.session.update({ where: { id }, data: { expiresAt } });
    const meReply = await app.inject({ url: me, headers: { cookie: oldCookie } });
    expect(meReply.json().user.id).toBe('dev-a');
    const [current, removed] = meReply.cookies;
    expect(current).toMatchObject({ name: 'la_moto_account', path: '/', httpOnly: true });
    expect(current.maxAge).toBeLessThanOrEqual(60);
    expect(removed).toMatchObject({ name: 'la_moto_session', path: '/api/v1', maxAge: 0 });
    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, 'x-csrf-token': meReply.json().csrfToken },
    });
    expect(logout.statusCode).toBe(204);
    expect((await app.inject({ url: me, headers: { cookie: oldCookie } })).json()).toEqual(guest);
  });

  it('validates the session and CSRF proof before saving allowed profile fields', async () => {
    const { state, cookie, id } = await login('dev-a');
    const patch = (payload: object, headers: Record<string, string>) =>
      app.inject({ method: 'PATCH', url: me, payload, headers });
    const auth = { cookie, 'x-csrf-token': state.csrfToken };
    expect((await patch({ city: 'Киев' }, {})).statusCode).toBe(401);
    expect((await patch({ city: 'Киев' }, { cookie })).json().code).toBe('CSRF_INVALID');
    expect((await patch({ role: 'admin' }, auth)).statusCode).toBe(400);
    expect((await patch({ mapRegion: 'Все регионы' }, auth)).statusCode).toBe(400);
    try {
      const saved = await patch(
        { city: ' Львов ', bikeIcon: '🏁', mapRegion: 'Одесса и область', bikeType: ' Эндуро ' },
        auth,
      );
      expect(saved.statusCode, saved.body).toBe(200);
      expect(saved.json().user).toMatchObject({
        city: 'Львов',
        bikeIcon: '🏁',
        role: 'user',
        mapRegion: 'Одесса и область',
        bikeType: 'Эндуро',
      });
      expect((await app.inject({ url: me, headers: { cookie } })).json()).toEqual(saved.json());
      await db.prisma.session.update({ where: { id }, data: { expiresAt: new Date(0) } });
      expect((await patch({ city: 'Киев' }, auth)).statusCode).toBe(401);
      expect((await app.inject({ url: me, headers: { cookie } })).json()).toEqual(guest);
    } finally {
      await db.prisma.user.update({
        where: { id: state.user.id },
        data: {
          city: state.user.city,
          bikeIcon: state.user.bikeIcon,
          mapRegion: state.user.mapRegion,
          bikeType: state.user.bikeType,
        },
      });
    }
  });
});
