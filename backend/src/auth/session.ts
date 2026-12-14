import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Prisma, PrismaClient, User } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { isLoopback } from '../config.js';
import { DraftError } from '../drafts/access.js';

import { contactPhone } from '../phone.js';
import { adminBikeIcon, avatarUrl } from './profile.js';
import type { Provider } from './oauth-providers.js';

export type LoginProvider = Provider | 'dev' | 'password';
declare module 'fastify' {
  interface FastifyInstance {
    localLoginEnabled: boolean;
  }
}

export function devLoginAvailable(request: FastifyRequest) {
  return request.server.localLoginEnabled && isLoopback(request.hostname);
}

const lifetime = 30 * 24 * 60 * 60;

export const recentlyIssued = (expiresAt: Date) =>
  expiresAt.getTime() - lifetime * 1000 >= Date.now() - 10 * 60_000;

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function legacyToken(request: FastifyRequest) {
  return request.headers.cookie?.match(/(?:^|;\s*)la_moto_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function accountToken(request: FastifyRequest) {
  return request.headers.cookie?.match(/(?:^|;\s*)la_moto_account=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function setCookie(request: FastifyRequest, reply: FastifyReply, token: string, seconds: number) {
  const secure = process.env.NODE_ENV === 'production' || request.protocol === 'https';
  const attributes = '; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : '');
  reply.header(
    'set-cookie',
    'la_moto_account=' + token + '; Path=/; Max-Age=' + seconds + attributes,
  );
  if (legacyToken(request))
    reply.header('set-cookie', 'la_moto_session=; Path=/api/v1; Max-Age=0' + attributes);
}

function csrfToken(token: string) {
  // Independent of the cookie digest kept in the database; the browser receives only this proof.
  return digest('csrf:' + token);
}

const profileRelations = {
  avatar: { select: { revision: true } },
  passwordCredential: { select: { email: true } },
} as const;
function meResponse(
  user: Prisma.UserGetPayload<{ include: typeof profileRelations }>,
  provider: string,
  csrf: string,
) {
  const { id, nickname, email, city, bikeIcon, mapRegion, bikeType, role } = user;
  return {
    user: {
      id,
      nickname,
      allowTelegram: user.allowTelegram,
      allowViber: user.allowViber,
      contactName: user.contactName,
      phone: user.phone,
      email,
      city,
      bikeIcon,
      mapRegion,
      bikeType,
      role,
      provider,
      allowMapMessages: user.allowMapMessages,
      useAvatarOnMap: user.useAvatarOnMap,
      avatarUrl: user.avatar ? avatarUrl(user.avatar.revision) : null,
      loginEmail: user.passwordCredential?.email ?? null,
    },
    csrfToken: csrf,
  };
}

export async function getSession(db: PrismaClient, request: FastifyRequest) {
  const token = accountToken(request) ?? legacyToken(request);
  if (!token) return null;
  const row = await db.session.findFirst({
    where: {
      id: digest(token),
      expiresAt: { gt: new Date() },
      ...(devLoginAvailable(request) ? {} : { provider: { not: 'dev' } }),
    },
    include: { user: true },
  });
  return row ? { ...row, csrfToken: csrfToken(token) } : null;
}

export async function requireSession(db: PrismaClient, request: FastifyRequest) {
  const session = await getSession(db, request);
  if (!session) throw new DraftError(401, 'AUTHENTICATION_REQUIRED', 'Войдите в аккаунт.');
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
    !hasCsrfProof(request, session.csrfToken)
  )
    throw new DraftError(403, 'CSRF_INVALID', 'Обновите страницу и повторите действие.');
  return session;
}

export function hasCsrfProof(request: FastifyRequest, expected: string) {
  const token = request.headers['x-csrf-token'];
  return (
    typeof token === 'string' &&
    /^[a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(Buffer.from(token), Buffer.from(expected))
  );
}

export async function issueSession(
  db: PrismaClient,
  request: FastifyRequest,
  reply: FastifyReply,
  account: string | ((tx: Prisma.TransactionClient) => Promise<Pick<User, 'id'>>),
  provider: LoginProvider,
) {
  const priorSessions = [accountToken(request), legacyToken(request)].flatMap((value) =>
    value ? [digest(value)] : [],
  );
  const token = randomBytes(32).toString('hex');
  const user = await db.$transaction(async (tx) => {
    const userId = typeof account === 'string' ? account : (await account(tx)).id;
    await tx.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: new Date() } }, { id: { in: priorSessions } }],
      },
    });
    const { user } = await tx.session.create({
      data: {
        id: digest(token),
        userId,
        provider,
        expiresAt: new Date(Date.now() + lifetime * 1000),
      },
      include: { user: { include: profileRelations } },
    });
    return user;
  });
  setCookie(request, reply, token, lifetime);
  return meResponse(user, provider, csrfToken(token));
}

export async function logout(db: PrismaClient, request: FastifyRequest, reply: FastifyReply) {
  const session = await requireSession(db, request);
  const legacy = legacyToken(request);
  await db.session.deleteMany({
    where: { id: { in: legacy ? [session.id, digest(legacy)] : [session.id] } },
  });
  setCookie(request, reply, '', 0);
  return reply.code(204).send();
}

export async function currentUser(db: PrismaClient, request: FastifyRequest, reply: FastifyReply) {
  const session = await getSession(db, request);
  const previous = legacyToken(request);
  if (session && previous && !accountToken(request)) {
    // Existing portal cookies only reach /api/v1. Preserve the original database expiry.
    setCookie(
      request,
      reply,
      previous,
      Math.max(0, Math.ceil((session.expiresAt.getTime() - Date.now()) / 1000)),
    );
  }
  if (!session) return { user: null, csrfToken: null };
  const user = await db.user.findUnique({
    where: { id: session.userId },
    include: profileRelations,
  });
  return user
    ? meResponse(user, session.provider, session.csrfToken)
    : { user: null, csrfToken: null };
}

export async function updateProfile(
  db: PrismaClient,
  request: FastifyRequest,
  fields: Partial<
    Pick<
      User,
      | 'nickname'
      | 'allowTelegram'
      | 'allowViber'
      | 'contactName'
      | 'phone'
      | 'city'
      | 'bikeIcon'
      | 'mapRegion'
      | 'bikeType'
      | 'useAvatarOnMap'
      | 'allowMapMessages'
    >
  >,
) {
  const session = await requireSession(db, request);
  const user = await db.$transaction(async (tx) => {
    if (fields.bikeIcon === adminBikeIcon) {
      const [owner] = await tx.$queryRaw<
        { role: string }[]
      >`SELECT role FROM users WHERE id=${session.userId} FOR NO KEY UPDATE`;
      if (owner?.role !== 'admin')
        throw new DraftError(403, 'ADMIN_ICON_ONLY', 'Эта иконка доступна только администраторам.');
    } else if (fields.useAvatarOnMap) {
      // Removing an avatar also updates the user first. Serialize both choices on that row.
      await tx.$queryRaw`SELECT id FROM users WHERE id=${session.userId} FOR NO KEY UPDATE`;
    }
    if (
      fields.useAvatarOnMap &&
      !(await tx.profileAvatar.count({ where: { userId: session.userId } }))
    )
      throw new DraftError(400, 'MISSING_AVATAR', 'Сначала загрузите фото профиля.');
    return tx.user.update({
      include: profileRelations,
      where: { id: session.userId },
      data: {
        allowMapMessages: fields.allowMapMessages,
        useAvatarOnMap: fields.useAvatarOnMap,
        allowTelegram: fields.allowTelegram,
        allowViber: fields.allowViber,
        contactName:
          fields.contactName === undefined ? undefined : fields.contactName?.trim() || null,
        phone:
          fields.phone === undefined
            ? undefined
            : contactPhone(fields.phone, (path, message) => {
                throw new DraftError(400, 'INVALID_PHONE', message, [{ path, message }]);
              }),
        nickname: fields.nickname?.trim(),
        city: fields.city?.trim(),
        bikeIcon: fields.bikeIcon,
        mapRegion: fields.mapRegion,
        bikeType: fields.bikeType?.trim(),
      },
    });
  });
  return meResponse(user, session.provider, session.csrfToken);
}
