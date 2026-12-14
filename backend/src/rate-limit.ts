import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { PrismaClient } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { DraftError } from './drafts/access.js';
export function clientAddress(request: FastifyRequest) {
  const forwarded = request.headers['x-vercel-forwarded-for'];
  if (process.env.VERCEL === '1' && typeof forwarded === 'string' && isIP(forwarded))
    return forwarded;
  return request.ip;
}

export async function countAttempt(db: PrismaClient, scope: string, value: string, limit: number) {
  const key = createHash('sha256')
    .update(scope + ':' + value)
    .digest('hex');
  // Reserve an attempt before processing the request. One atomic counter is shared by all API instances.
  const entries = await db.$queryRaw<{ attempts: number }[]>`
    INSERT INTO password_rate_limits (key, attempts, "expiresAt")
    VALUES (${key}, 1, now() + interval '15 minutes')
    ON CONFLICT (key) DO UPDATE SET attempts = CASE WHEN password_rate_limits."expiresAt" <= now() THEN 1 ELSE password_rate_limits.attempts + 1 END,
      "expiresAt" = CASE WHEN password_rate_limits."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE password_rate_limits."expiresAt" END
    WHERE password_rate_limits."expiresAt" <= now() OR password_rate_limits.attempts < ${limit}
    RETURNING attempts
  `;
  if (!entries.length)
    throw new DraftError(429, 'RATE_LIMITED', 'Слишком много попыток. Попробуйте через 15 минут.');
}
