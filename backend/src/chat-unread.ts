import { Prisma } from '@prisma/client';

export function unreadMessages(userId: string) {
  return Prisma.sql`FROM listing_chats c JOIN chat_messages m ON m."chatId"=c.id
      WHERE m."deletedAt" IS NULL AND m."senderId" <> ${userId} AND (
        (c."buyerId"=${userId} AND m.sequence > c."buyerReadThrough") OR
        (c."sellerId"=${userId} AND m.sequence > c."sellerReadThrough"))`;
}
