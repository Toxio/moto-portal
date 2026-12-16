import { PrismaClient } from '@prisma/client';

export function connectDatabase(url: string) {
  const datasource = new URL(url);
  // Vercel scales instances independently. Queue concurrent reads within each instance.
  if (process.env.VERCEL === '1') datasource.searchParams.set('connection_limit', '1');
  const prisma = new PrismaClient({ datasourceUrl: datasource.href });
  return {
    prisma,
    check: async () => {
      // Resolve the relations and columns required by this release without scanning user data.
      await prisma.$queryRaw`SELECT s.id, c."listingId", c.revision, m.sequence, m.revision, m."deletedAt", m."editedAt", f."storageBytes", p."userId", r.attempts
        FROM sessions s, listing_chats c, chat_messages m, media f, password_credentials p, password_rate_limits r LIMIT 0`;
    },
  };
}
