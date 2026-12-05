import { PrismaClient } from '@prisma/client';

export function connectDatabase(url: string) {
  const prisma = new PrismaClient({ datasourceUrl: url });
  return {
    prisma,
    check: async () => {
      // Resolve the relations and columns required by this release without scanning user data.
      await prisma.$queryRaw`SELECT s.id, c."listingId", c.revision, m.sequence, m.revision, m."deletedAt", m."editedAt", f."storageBytes", p."userId", r.attempts
        FROM sessions s, listing_chats c, chat_messages m, media f, password_credentials p, password_rate_limits r LIMIT 0`;
    },
  };
}
