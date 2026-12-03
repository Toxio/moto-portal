import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Prisma, type UserRole } from '@prisma/client';
import { DraftError } from '../drafts/access.js';

export interface PasswordAccountInput {
  nickname: string;
  bikeIcon?: string;
  email: string;
  password: string;
}

export const passwordLimits = { minLength: 12, maxLength: 128 } as const;
const hashVersion = 'scrypt-v1';
const keyLength = 64;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keyLength, scryptOptions, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

function invalid(field: keyof PasswordAccountInput, message: string): never {
  throw new DraftError(400, 'INVALID_REQUEST', message, [{ path: field, message }]);
}

export function loginEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    invalid('email', 'Введите адрес электронной почты.');
  return email;
}

async function hashPassword(password: string) {
  const length = [...password].length;
  if (length < passwordLimits.minLength || length > passwordLimits.maxLength)
    invalid('password', 'Пароль должен содержать от 12 до 128 символов.');

  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return [hashVersion, salt.toString('hex'), hash.toString('hex')].join('$');
}

export async function createPasswordUser(
  db: Prisma.TransactionClient,
  input: PasswordAccountInput,
  role: UserRole = 'user',
) {
  const email = loginEmail(input.email);
  const nickname = input.nickname.trim();
  if (!nickname || [...nickname].length > 80)
    invalid('nickname', 'Укажите имя профиля длиной до 80 символов.');
  const passwordHash = await hashPassword(input.password);
  try {
    return await db.user.create({
      data: {
        nickname,
        email,
        role,
        bikeIcon: input.bikeIcon,
        passwordCredential: { create: { email, passwordHash } },
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002')
      throw error;
    const message = 'Этот адрес уже используется для входа.';
    throw new DraftError(409, 'EMAIL_TAKEN', message, [{ path: 'email', message }]);
  }
}

export async function verifyPassword(
  db: Prisma.TransactionClient,
  email: string,
  password: string,
) {
  const [row] = await db.$queryRaw<
    { userId: string; passwordHash: string }[]
  >`SELECT "userId", "passwordHash" FROM password_credentials WHERE email = ${email} FOR SHARE`;
  if (!(await matchesPassword(row?.passwordHash, password)) || !row)
    throw new DraftError(401, 'INVALID_CREDENTIALS', 'Неверный адрес или пароль.');
  return row.userId;
}

async function matchesPassword(passwordHash: string | undefined, password: string) {
  const [version, salt, hash] = passwordHash?.split('$') ?? [];
  // Unknown addresses incur the same scrypt work and return the same error as a wrong password.
  const key = await derive(password, salt ? Buffer.from(salt, 'hex') : Buffer.alloc(16));
  const expected = hash ? Buffer.from(hash, 'hex') : Buffer.alloc(keyLength);
  const matches = expected.length === key.length && timingSafeEqual(key, expected);
  return version === hashVersion && matches;
}

export type CredentialChange = { email?: string; newPassword?: string; currentPassword?: string };

export async function changeCredentials(
  db: Prisma.TransactionClient,
  userId: string,
  sessionId: string,
  input: CredentialChange,
  recentExternalLogin: boolean,
) {
  await db.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR NO KEY UPDATE`;
  if (
    !(await db.session.count({ where: { id: sessionId, userId, expiresAt: { gt: new Date() } } }))
  )
    throw new DraftError(401, 'AUTHENTICATION_REQUIRED', 'Войдите в аккаунт.');
  const credential = await db.passwordCredential.findUnique({ where: { userId } });
  if (credential) {
    if (
      !input.currentPassword ||
      !(await matchesPassword(credential.passwordHash, input.currentPassword))
    )
      throw new DraftError(403, 'WRONG_PASSWORD', 'Неверный текущий пароль.');
  } else if (!recentExternalLogin) {
    throw new DraftError(
      403,
      'REAUTH_REQUIRED',
      'Войдите в аккаунт ещё раз, чтобы изменить данные для входа.',
    );
  }
  const email = input.email !== undefined ? loginEmail(input.email) : credential?.email;
  if (!email) invalid('email', 'Укажите электронную почту.');
  const passwordHash = input.newPassword ? await hashPassword(input.newPassword) : undefined;
  try {
    if (credential) {
      await db.passwordCredential.update({ where: { userId }, data: { email, passwordHash } });
    } else if (passwordHash) {
      await db.passwordCredential.create({ data: { userId, email, passwordHash } });
    }
    if (input.email !== undefined) await db.user.update({ where: { id: userId }, data: { email } });
    await db.session.deleteMany({ where: { userId, id: { not: sessionId } } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
      throw new DraftError(409, 'EMAIL_TAKEN', 'Этот адрес уже используется для входа.');
    throw err;
  }
}
