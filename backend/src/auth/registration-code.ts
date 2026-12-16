import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { DraftError } from '../drafts/access.js';
import { sendRegistrationCode } from './registration-mail.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function requestRegistrationCode(db: PrismaClient, email: string, russian: boolean) {
  const now = new Date();
  await db.registrationCode.deleteMany({ where: { expiresAt: { lte: now } } });
  if (await db.passwordCredential.findUnique({ where: { email }, select: { userId: true } }))
    throw new DraftError(409, 'EMAIL_TAKEN', 'Этот адрес уже используется для входа.');

  const challenge = randomBytes(32).toString('hex');
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const id = digest(challenge);
  await db.registrationCode.create({
    data: {
      id,
      email,
      codeHash: digest(challenge + ':' + code),
      expiresAt: new Date(now.getTime() + 600_000),
    },
  });
  try {
    await sendRegistrationCode(email, code, russian);
  } catch (error) {
    await db.registrationCode.deleteMany({ where: { id } });
    throw error;
  }
  return { challenge };
}

export async function consumeRegistrationCode(
  tx: Prisma.TransactionClient,
  email: string,
  challenge: string,
  code: string,
) {
  const { count } = await tx.registrationCode.deleteMany({
    where: {
      id: digest(challenge),
      email,
      codeHash: digest(challenge + ':' + code),
      expiresAt: { gt: new Date() },
    },
  });
  if (!count) throw new DraftError(400, 'INVALID_CODE', 'Код неверный или срок действия истёк.');
}
