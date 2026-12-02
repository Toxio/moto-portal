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

export async function createPasswordUser(
  db: Prisma.TransactionClient,
  input: PasswordAccountInput,
  role: UserRole = 'user',
) {
  const email = loginEmail(input.email);
  const nickname = input.nickname.trim();
  if (!nickname || [...nickname].length > 80)
    invalid('nickname', 'Укажите имя профиля длиной до 80 символов.');
  const length = [...input.password].length;
  if (length < passwordLimits.minLength || length > passwordLimits.maxLength)
    invalid('password', 'Пароль должен содержать от 12 до 128 символов.');

  const salt = randomBytes(16);
  const hash = await derive(input.password, salt);
  const passwordHash = [hashVersion, salt.toString('hex'), hash.toString('hex')].join('$');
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
  const row = await db.passwordCredential.findUnique({ where: { email } });
  const [version, salt, hash] = row?.passwordHash.split('$') ?? [];
  // Unknown addresses incur the same scrypt work and return the same error as a wrong password.
  const key = await derive(password, salt ? Buffer.from(salt, 'hex') : Buffer.alloc(16));
  const expected = hash ? Buffer.from(hash, 'hex') : Buffer.alloc(keyLength);
  const matches = expected.length === key.length && timingSafeEqual(key, expected);
  if (!row || version !== hashVersion || !matches)
    throw new DraftError(401, 'INVALID_CREDENTIALS', 'Неверный адрес или пароль.');
  return row.userId;
}
