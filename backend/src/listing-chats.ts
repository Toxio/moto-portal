import { Prisma, type ListingStatus, type PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { avatarUrl } from './auth/profile.js';
import { visibleSince } from './map.js';
import { requireSession } from './auth/session.js';
import { cursorFor, readCursor } from './catalog.js';
import { DraftError } from './drafts/access.js';
import {
  riderSchema,
  chatListSchema,
  chatParams,
  chatRef,
  chatSchema,
  historySchema,
  listQuery,
  messageBody,
  messageRef,
  messageSchema,
  messagesQuery,
  openBody,
} from './chat-schemas.js';

const prefix = '/api/v1/me/conversations';
const error = { $ref: 'ApiError#' };
const errors = { 400: error, 401: error, 403: error, 404: error };
const publicRider = {
  id: true,
  nickname: true,
  avatar: { select: { revision: true } },
  sessions: {
    where: { onlineUntil: { not: null } },
    orderBy: { onlineUntil: 'desc' },
    take: 1,
    select: { onlineUntil: true },
  },
} satisfies Prisma.UserSelect;
const peer = {
  ...publicRider,
  allowMapMessages: true,
  mapPresence: { select: { seenAt: true } },
} as const;
const reachable: Prisma.UserWhereInput = {
  OR: [
    { passwordCredential: { isNot: null } },
    { identities: { some: {} } },
    { sessions: { some: {} } },
  ],
};
function rider(user: Prisma.UserGetPayload<{ select: typeof publicRider }>) {
  return {
    id: user.id,
    nickname: user.nickname,
    avatarUrl: user.avatar ? avatarUrl(user.avatar.revision) : null,
    online: (user.sessions[0]?.onlineUntil?.getTime() ?? 0) > Date.now(),
  };
}
const messageFields = {
  id: true,
  clientMessageId: true,
  senderId: true,
  sequence: true,
  text: true,
  createdAt: true,
} as const;
const chatFields = {
  id: true,
  listing: { select: { id: true, title: true, imageUrl: true, status: true } },
  buyer: { select: peer },
  seller: { select: peer },
  updatedAt: true,
  messages: { select: messageFields, orderBy: { sequence: 'desc' }, take: 1 },
} satisfies Prisma.ListingChatSelect;
type Chat = Prisma.ListingChatGetPayload<{ select: typeof chatFields }>;
type Paging = { limit?: number; cursor?: string };
type NewMessage = { clientMessageId: string; text: string };

function summary(chat: Chat, userId: string) {
  const other = chat.buyer.id === userId ? chat.seller : chat.buyer;
  return {
    id: chat.id,
    listing: chat.listing,
    otherUser: rider(other),
    onMap: !!other.mapPresence && other.mapPresence.seenAt > visibleSince(false),
    canSendMessages: !!chat.listing || chat.messages.length > 0 || other.allowMapMessages,
    updatedAt: chat.updatedAt,
    lastMessage: chat.messages[0] ?? null,
  };
}
function unreadMessages(userId: string) {
  return Prisma.sql`FROM listing_chats c JOIN chat_messages m ON m."chatId"=c.id
      WHERE m."senderId" <> ${userId} AND (
        (c."buyerId"=${userId} AND m.sequence > c."buyerReadThrough") OR
        (c."sellerId"=${userId} AND m.sequence > c."sellerReadThrough"))`;
}
function membership(userId: string): Prisma.ListingChatWhereInput {
  // The seller sees an inquiry after its first message, even if the listing has since closed.
  return { OR: [{ buyerId: userId }, { sellerId: userId, messageCount: { gt: 0 } }] };
}
function messagesDisabled() {
  return new DraftError(403, 'MAP_MESSAGES_DISABLED', 'Байкер отключил новые личные чаты.');
}
function missingChat() {
  return new DraftError(404, 'NOT_FOUND', 'Переписка не найдена.');
}
function invalidCursor() {
  return new DraftError(400, 'INVALID_CURSOR', 'Некорректный курсор переписки.');
}

async function openChat(db: PrismaClient, listingId: string, buyerId: string) {
  return db.$transaction(async (tx) => {
    // Archiving the listing and starting a new conversation must have a definite order.
    const [listing] = await tx.$queryRaw<
      { ownerId: string | null; source: string | null; status: ListingStatus }[]
    >`
      SELECT "ownerId", source, status FROM listings WHERE id = ${listingId} FOR SHARE
    `;
    const notFound = () => new DraftError(404, 'NOT_FOUND', 'Объявление недоступно.');
    if (!listing) throw notFound();
    if (listing.source || !listing.ownerId)
      throw new DraftError(
        403,
        'EXTERNAL_LISTING',
        'У продавца этого объявления нет чата на портале.',
      );
    if (listing.ownerId === buyerId)
      throw new DraftError(409, 'OWN_LISTING', 'Это ваше объявление.');
    if (listing.status === 'published')
      await tx.listingChat.createMany({
        data: [{ listingId, buyerId, sellerId: listing.ownerId }],
        skipDuplicates: true,
      });
    const chat = await tx.listingChat.findUnique({
      where: { listingId_buyerId: { listingId, buyerId } },
      select: chatFields,
    });
    if (!chat) throw notFound();
    return summary(chat, buyerId);
  });
}

async function sendMessage(db: PrismaClient, id: string, senderId: string, input: NewMessage) {
  const text = input.text.trim();
  if (!text) throw new DraftError(400, 'EMPTY_MESSAGE', 'Введите текст сообщения.');
  return db.$transaction(async (tx) => {
    // Serialize this sender across conversations and API processes for one rate window.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${senderId} FOR NO KEY UPDATE`;
    const [chat] = await tx.$queryRaw<{ messageCount: number; canSend: boolean }[]>`
      SELECT c."messageCount", (c."listingId" IS NOT NULL OR c."messageCount" > 0 OR recipient."allowMapMessages") AS "canSend"
      FROM listing_chats c JOIN users recipient
        ON recipient.id = CASE WHEN c."buyerId" = ${senderId} THEN c."sellerId" ELSE c."buyerId" END
      WHERE c.id = ${id}
      AND (c."buyerId" = ${senderId} OR (c."sellerId" = ${senderId} AND (c."messageCount" > 0 OR c."listingId" IS NULL)))
      FOR UPDATE OF c
    `;
    if (!chat) throw missingChat();
    const existing = await tx.chatMessage.findUnique({
      where: {
        chatId_senderId_clientMessageId: {
          chatId: id,
          senderId,
          clientMessageId: input.clientMessageId,
        },
      },
      select: messageFields,
    });
    if (existing) {
      if (existing.text !== text)
        throw new DraftError(
          409,
          'MESSAGE_ID_REUSED',
          'Этот идентификатор уже использован для другого сообщения.',
        );
      return existing;
    }
    if (!chat.canSend) throw messagesDisabled();
    const now = new Date();
    const recent = await tx.chatMessage.count({
      where: { senderId, createdAt: { gt: new Date(now.getTime() - 60_000) } },
    });
    if (recent >= 20)
      throw new DraftError(
        429,
        'MESSAGE_RATE_LIMIT',
        'Слишком много сообщений. Повторите через минуту.',
      );
    const sequence = chat.messageCount + 1;
    const message = await tx.chatMessage.create({
      data: {
        chatId: id,
        senderId,
        clientMessageId: input.clientMessageId,
        text,
        sequence,
        createdAt: now,
      },
      select: messageFields,
    });
    await tx.listingChat.update({
      where: { id },
      data: { updatedAt: now, messageCount: sequence },
    });
    return message;
  });
}

export function registerListingChats(app: FastifyInstance, db: PrismaClient) {
  app.addSchema(messageSchema);
  app.addSchema(chatSchema);

  app.post(
    prefix + '/presence',
    {
      schema: {
        operationId: 'updateChatPresence',
        response: {
          200: { type: 'object', additionalProperties: false },
          ...errors,
        },
      },
    },
    async (request) => {
      const session = await requireSession(db, request);
      const now = Date.now();
      // Multiple visible tabs share a lease. Signing out deletes it with the session.
      if ((session.onlineUntil?.getTime() ?? 0) < now + 90_000) {
        await db.session.updateMany({
          where: {
            id: session.id,
            OR: [{ onlineUntil: null }, { onlineUntil: { lt: new Date(now + 90_000) } }],
          },
          data: { onlineUntil: new Date(Math.min(session.expiresAt.getTime(), now + 120_000)) },
        });
      }
      return {};
    },
  );

  app.get<{ Querystring: { q?: string } }>(
    prefix + '/riders',
    {
      schema: {
        operationId: 'findMessageRecipients',
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            q: { type: 'string', minLength: 2, maxLength: 80 },
          },
        },
        response: {
          200: {
            type: 'object',
            required: ['items'],
            properties: {
              items: { type: 'array', items: riderSchema },
            },
          },
          ...errors,
        },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const q = request.query.q?.trim();
      if (q !== undefined && q.length < 2)
        throw new DraftError(400, 'SHORT_QUERY', 'Введите минимум два символа.');
      const users = await db.user.findMany({
        where: {
          id: { not: userId },
          AND: [reachable],
          OR: [
            { allowMapMessages: true },
            {
              buyingChats: { some: { sellerId: userId, listingId: null, messageCount: { gt: 0 } } },
            },
            {
              sellingChats: { some: { buyerId: userId, listingId: null, messageCount: { gt: 0 } } },
            },
          ],
          ...(q
            ? { nickname: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const } }
            : { sessions: { some: { onlineUntil: { gt: new Date() } } } }),
        },
        orderBy: [{ nickname: 'asc' }, { id: 'asc' }],
        take: 20,
        select: publicRider,
      });
      return { items: users.map(rider) };
    },
  );

  app.get(
    prefix + '/unread',
    {
      schema: {
        operationId: 'countUnreadMessages',
        response: {
          200: { type: 'object', required: ['count'], properties: { count: { type: 'integer' } } },
          ...errors,
        },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const [result] = await db.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count
      ${unreadMessages(userId)}`;
      return result;
    },
  );

  app.post<{ Params: { id: string }; Body: { sequence: number } }>(
    prefix + '/:id/read',
    {
      schema: {
        operationId: 'markConversationRead',
        params: chatParams,
        body: {
          type: 'object',
          required: ['sequence'],
          additionalProperties: false,
          properties: { sequence: { type: 'integer', minimum: 1, maximum: 2147483647 } },
        },
        response: {
          200: { type: 'object', properties: {}, additionalProperties: false },
          ...errors,
        },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const { sequence } = request.body;
      const updated = await db.$executeRaw`UPDATE listing_chats SET
      "buyerReadThrough"=CASE WHEN "buyerId"=${userId} THEN greatest("buyerReadThrough",${sequence}) ELSE "buyerReadThrough" END,
      "sellerReadThrough"=CASE WHEN "sellerId"=${userId} THEN greatest("sellerReadThrough",${sequence}) ELSE "sellerReadThrough" END
      WHERE id=${request.params.id} AND ("buyerId"=${userId} OR "sellerId"=${userId}) AND "messageCount">=${sequence}`;
      if (!updated) throw missingChat();
      return {};
    },
  );

  app.post<{ Body: { bikerId: string; source?: 'directory' } }>(
    prefix + '/biker',
    {
      schema: {
        operationId: 'openBikerConversation',
        body: {
          type: 'object',
          required: ['bikerId'],
          additionalProperties: false,
          properties: {
            bikerId: { type: 'string', minLength: 1, maxLength: 200 },
            source: { type: 'string', enum: ['directory'] },
          },
        },
        response: { 200: chatRef, ...errors, 409: error },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const { bikerId } = request.body;
      if (userId === bikerId) throw new DraftError(409, 'OWN_PROFILE', 'Это ваш профиль.');
      return db.$transaction(async (tx) => {
        const visible =
          request.body.source === 'directory'
            ? await tx.user.findFirst({
                where: { id: bikerId, ...reachable },
                select: { allowMapMessages: true },
              })
            : (
                await tx.$queryRaw<{ allowMapMessages: boolean }[]>`
          SELECT u."allowMapMessages" FROM map_presence p JOIN users u ON u.id = p."userId"
          WHERE p."userId" = ${bikerId} AND p."seenAt" > ${visibleSince(false)} FOR SHARE OF p`
              )[0];
        if (!visible)
          throw new DraftError(
            404,
            'NOT_FOUND',
            request.body.source ? 'Пользователь недоступен.' : 'Байкер уже скрыл отметку.',
          );
        if (visible.allowMapMessages)
          await tx.listingChat.createMany({
            data: [{ buyerId: userId, sellerId: bikerId }],
            skipDuplicates: true,
          });
        const chat = await tx.listingChat.findFirst({
          where: {
            listingId: null,
            ...(!visible.allowMapMessages && { messageCount: { gt: 0 } }),
            OR: [
              { buyerId: userId, sellerId: bikerId },
              { buyerId: bikerId, sellerId: userId },
            ],
          },
          select: chatFields,
        });
        if (!chat) throw messagesDisabled();
        return summary(chat, userId);
      });
    },
  );

  app.post<{ Body: { listingId: string } }>(
    prefix,
    {
      schema: {
        operationId: 'openListingConversation',
        body: openBody,
        response: { 200: chatRef, ...errors, 409: error },
      },
    },
    async (request) =>
      openChat(db, request.body.listingId, (await requireSession(db, request)).userId),
  );

  app.get<{ Querystring: Paging & { kind?: 'listing' | 'map' } }>(
    prefix,
    {
      schema: {
        operationId: 'listMyConversations',
        querystring: listQuery,
        response: { 200: chatListSchema, ...errors },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const { cursor, kind, limit = 30 } = request.query;
      const cutoff = cursor ? readCursor(cursor) : null;
      if (cursor && !cutoff) throw invalidCursor();
      const [chats, counts] = await db.$transaction(
        [
          db.listingChat.findMany({
            where: {
              ...membership(userId),
              ...(kind && { listingId: kind === 'map' ? null : { not: null } }),
              ...(cutoff && {
                AND: [
                  {
                    OR: [
                      { updatedAt: { lt: cutoff.at } },
                      { updatedAt: cutoff.at, id: { lt: cutoff.id } },
                    ],
                  },
                ],
              }),
            },
            select: chatFields,
            orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
            take: limit + 1,
          }),
          db.$queryRaw<{ id: string; personal: boolean; count: number }[]>`
          SELECT c.id, c."listingId" IS NULL AS personal, count(*)::int AS count
          ${unreadMessages(userId)}
          GROUP BY c.id
        `,
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
      const unread = { listing: 0, map: 0 };
      const byChat = new Map<string, number>();
      for (const { id, personal, count } of counts) {
        unread[personal ? 'map' : 'listing'] += count;
        byChat.set(id, count);
      }
      const page = chats.slice(0, limit);
      const last = page.at(-1);
      return {
        unread,
        items: page.map((chat) => ({
          ...summary(chat, userId),
          unreadCount: byChat.get(chat.id) ?? 0,
        })),
        nextCursor: last && chats.length > limit ? cursorFor(last.updatedAt, last.id) : null,
      };
    },
  );

  app.get<{ Params: { id: string }; Querystring: Paging & { after?: string } }>(
    prefix + '/:id/messages',
    {
      schema: {
        operationId: 'listConversationMessages',
        params: chatParams,
        querystring: messagesQuery,
        response: { 200: historySchema, ...errors },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      const { id } = request.params;
      const { cursor, after, limit = 50 } = request.query;
      if (cursor && after) throw invalidCursor();
      return db.$transaction(
        async (tx) => {
          const chat = await tx.listingChat.findFirst({
            where: { id, OR: [membership(userId), { listingId: null, sellerId: userId }] },
            select: chatFields,
          });
          if (!chat) throw missingChat();
          const boundary = cursor ?? after;
          const marker = boundary
            ? await tx.chatMessage.findFirst({
                where: { id: boundary, chatId: id },
                select: { sequence: true },
              })
            : null;
          if (boundary && !marker) throw invalidCursor();
          const rows = await tx.chatMessage.findMany({
            where: {
              chatId: id,
              ...(marker && {
                sequence: after ? { gt: marker.sequence } : { lt: marker.sequence },
              }),
            },
            select: messageFields,
            orderBy: { sequence: after ? 'asc' : 'desc' },
            take: limit + 1,
          });
          const items = rows.slice(0, limit);
          const nextCursor = rows.length > limit ? items[limit - 1].id : null;
          return {
            conversation: summary(chat, userId),
            items: after ? items : items.reverse(),
            nextCursor,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    },
  );

  app.post<{ Params: { id: string }; Body: NewMessage }>(
    prefix + '/:id/messages',
    {
      schema: {
        operationId: 'sendConversationMessage',
        params: chatParams,
        body: messageBody,
        response: { 200: messageRef, ...errors, 409: error, 429: error },
      },
    },
    async (request, reply) => {
      const { userId } = await requireSession(db, request);
      try {
        return await sendMessage(db, request.params.id, userId, request.body);
      } catch (err) {
        if (err instanceof DraftError && err.statusCode === 429) reply.header('retry-after', '60');
        throw err;
      }
    },
  );
}
