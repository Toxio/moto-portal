import { Prisma, type ListingStatus, type PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { avatarUrl } from './auth/profile.js';
import { hasVisiblePresence, visibleSince } from './map.js';
import { notifyChatRecipient } from './chat-push.js';
import { unreadMessages } from './chat-unread.js';
import { requireSession } from './auth/session.js';
import { cursorFor, readCursor } from './catalog.js';
import { DraftError } from './drafts/access.js';
import {
  riderSchema,
  chatListSchema,
  type ExchangeSnapshot,
  chatParams,
  chatRef,
  chatSchema,
  historySchema,
  listQuery,
  messageBody,
  messageRef,
  revision,
  messageLength,
  uuid,
  messageSchema,
  messagesQuery,
  openBody,
} from './chat-schemas.js';

const prefix = '/api/v1/me/conversations';
const presenceLifetimeMs = 5 * 60_000;
const presenceRenewalWindowMs = 3 * 60_000;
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
  mapPresence: { select: { seenAt: true, sosOnly: true, sosUntil: true } },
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
  editedAt: true,
  exchange: true,
  exchangeState: true,
  deletedAt: true,
  revision: true,
} as const;
const chatFields = {
  buyerCleared: true,
  sellerCleared: true,
  id: true,
  listing: { select: { id: true, title: true, imageUrl: true, status: true, isPremium: true } },
  buyer: { select: peer },
  seller: { select: peer },
  updatedAt: true,
  revision: true,
  messages: { select: messageFields, orderBy: { sequence: 'desc' }, take: 1 },
} satisfies Prisma.ListingChatSelect;
type Chat = Prisma.ListingChatGetPayload<{ select: typeof chatFields }>;
type Paging = { limit?: number; cursor?: string };
type NewMessage = { clientMessageId: string; text: string };

function summary(chat: Chat, userId: string) {
  const clearedThrough = chat.buyer.id === userId ? chat.buyerCleared : chat.sellerCleared;
  const other = chat.buyer.id === userId ? chat.seller : chat.buyer;
  return {
    id: chat.id,
    listing: chat.listing,
    otherUser: rider(other),
    onMap: hasVisiblePresence(other.mapPresence),
    canSendMessages: !!chat.listing || chat.messages.length > 0 || other.allowMapMessages,
    updatedAt: chat.updatedAt,
    revision: chat.revision,
    clearedThrough,
    lastMessage: chat.messages.find((m) => m.sequence > clearedThrough) ?? null,
  };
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

async function lockPeers(tx: Prisma.TransactionClient, first: string, second: string) {
  const pair = JSON.stringify([first, second].sort());
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pair}, 0))`;
}

function between(first: string, second: string) {
  return {
    OR: [
      { ownerId: first, peerId: second },
      { ownerId: second, peerId: first },
    ],
  };
}

async function requireUnblocked(tx: Prisma.TransactionClient, first: string, second: string) {
  await lockPeers(tx, first, second);
  if (await tx.chatBlock.findFirst({ where: between(first, second) }))
    throw new DraftError(403, 'CHAT_BLOCKED', 'Отправка сообщений заблокирована.');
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

export async function appendChatMessage(
  tx: Prisma.TransactionClient,
  id: string,
  senderId: string,
  input: NewMessage,
  exchange?: ExchangeSnapshot,
) {
  const text = input.text.trim();
  if (!text) throw new DraftError(400, 'EMPTY_MESSAGE', 'Введите текст сообщения.');
  // Serialize this sender across conversations and API processes for one rate window.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${senderId} FOR NO KEY UPDATE`;
  const [chat] = await tx.$queryRaw<
    { messageCount: number; canSend: boolean; revision: number; recipientId: string }[]
  >`
      SELECT recipient.id AS "recipientId", c."messageCount", c.revision, (c."listingId" IS NOT NULL OR c."messageCount" > 0 OR recipient."allowMapMessages") AS "canSend"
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
    const original = existing.exchange as ExchangeSnapshot | null;
    const sameContent =
      original || exchange
        ? original?.listingId === exchange?.listingId &&
          original?.payer === exchange?.payer &&
          original?.amount === exchange?.amount &&
          original?.currency === exchange?.currency
        : existing.editedAt || existing.text === text;
    if (!existing.deletedAt && !sameContent)
      throw new DraftError(
        409,
        'MESSAGE_ID_REUSED',
        'Этот идентификатор уже использован для другого сообщения.',
      );
    return { message: existing, notification: null };
  }
  if (
    exchange &&
    (await tx.chatMessage.findFirst({
      where: {
        chatId: id,
        offeredListingId: exchange.listingId,
        exchangeState: 'active',
        deletedAt: null,
      },
      select: { id: true },
    }))
  )
    throw new DraftError(409, 'EXCHANGE_EXISTS', 'Этот мотоцикл уже предложен на обмен.');
  await requireUnblocked(tx, senderId, chat.recipientId);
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
      ...(exchange && { exchange, exchangeState: 'active', offeredListingId: exchange.listingId }),
      text,
      sequence,
      revision: chat.revision + 1,
      createdAt: now,
    },
    select: messageFields,
  });
  await tx.listingChat.update({
    where: { id },
    data: { updatedAt: now, messageCount: sequence, revision: chat.revision + 1 },
  });
  return {
    message,
    notification: { recipientId: chat.recipientId, chatId: id, messageId: message.id },
  };
}

type MessageTarget = { id: string; messageId: string };
type EditMessage = { text: string; revision: number };

async function changeMessage(
  db: PrismaClient,
  target: MessageTarget,
  userId: string,
  edit?: EditMessage,
) {
  const clean = edit?.text.trim();
  if (edit && !clean) throw new DraftError(400, 'EMPTY_MESSAGE', 'Введите текст сообщения.');
  return db.$transaction(async (tx) => {
    // All writes take the conversation lock before assigning the next revision.
    const [chat] = await tx.$queryRaw<{ revision: number; peerId: string }[]>`
      SELECT revision, CASE WHEN "buyerId"=${userId} THEN "sellerId" ELSE "buyerId" END AS "peerId" FROM listing_chats WHERE id=${target.id}
        AND ("buyerId"=${userId} OR "sellerId"=${userId}) FOR UPDATE`;
    if (!chat) throw missingChat();
    const message = await tx.chatMessage.findFirst({
      where: { id: target.messageId, chatId: target.id, senderId: userId },
      select: messageFields,
    });
    if (!message) throw missingChat();
    if (edit) await requireUnblocked(tx, userId, chat.peerId);
    if (edit && message.exchange)
      throw new DraftError(
        409,
        'EXCHANGE_IMMUTABLE',
        'Чтобы изменить условия, отзовите предложение и отправьте новое.',
      );
    if (!edit && message.deletedAt) return message;
    if (edit && !message.deletedAt && clean === message.text) return message;
    if (edit && (message.deletedAt || edit.revision !== message.revision))
      throw new DraftError(409, 'MESSAGE_CHANGED', 'Сообщение уже изменено или удалено.');
    const revision = chat.revision + 1;
    await tx.listingChat.update({ where: { id: target.id }, data: { revision } });
    return tx.chatMessage.update({
      where: { id: target.messageId },
      data: edit
        ? { text: clean, editedAt: new Date(), revision }
        : {
            text: 'Сообщение удалено',
            deletedAt: new Date(),
            revision,
            ...(message.exchange
              ? { exchange: Prisma.DbNull, exchangeState: null, offeredListingId: null }
              : {}),
          },
      select: messageFields,
    });
  });
}

export function registerListingChats(app: FastifyInstance, db: PrismaClient) {
  app.addSchema(messageSchema);
  app.addSchema(chatSchema);

  app.post<{
    Params: { id: string };
    Body: { action: 'clear' | 'block' | 'unblock' | 'report'; reason?: string };
  }>(
    prefix + '/:id/actions',
    {
      schema: {
        operationId: 'manageConversation',
        params: chatParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['clear', 'block', 'unblock', 'report'] },
            reason: { type: 'string', maxLength: 1000 },
          },
        },
        response: { 200: { type: 'object', additionalProperties: false }, ...errors },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const { id } = req.params;
      const { action } = req.body;
      await db.$transaction(async (tx) => {
        const chat = await tx.listingChat.findFirst({
          where: { id, OR: [membership(userId), { listingId: null, sellerId: userId }] },
          select: { buyerId: true, sellerId: true },
        });
        if (!chat) throw missingChat();
        const buyer = chat.buyerId === userId;
        const peerId = buyer ? chat.sellerId : chat.buyerId;
        if (action === 'clear') {
          const cleared = buyer ? Prisma.sql`"buyerCleared"` : Prisma.sql`"sellerCleared"`;
          const read = buyer ? Prisma.sql`"buyerReadThrough"` : Prisma.sql`"sellerReadThrough"`;
          await tx.$executeRaw`UPDATE listing_chats SET ${cleared}="messageCount", ${read}="messageCount", revision=revision+1 WHERE id=${id}`;
        } else if (action === 'report') {
          const reason = req.body.reason?.trim();
          if (!reason) throw new DraftError(400, 'EMPTY_REASON', 'Укажите причину жалобы.');
          await tx.chatReport.upsert({
            where: { reporterId_chatId: { reporterId: userId, chatId: id } },
            create: { reporterId: userId, peerId, chatId: id, reason },
            update: { reason, reviewed: false, createdAt: new Date() },
          });
        } else {
          await lockPeers(tx, userId, peerId);
          if (action === 'block')
            await tx.chatBlock.createMany({
              data: [{ ownerId: userId, peerId }],
              skipDuplicates: true,
            });
          else await tx.chatBlock.deleteMany({ where: { ownerId: userId, peerId } });
          await tx.$executeRaw`SELECT pg_notify('la_moto_chat_live', ${JSON.stringify({ users: [userId, peerId], chatId: id, kind: 'change' })})`;
        }
      });
      return {};
    },
  );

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
      const expiresAt = session.expiresAt.getTime();
      const renewBefore = new Date(Math.min(expiresAt, now + presenceRenewalWindowMs));
      if (!session.onlineUntil || session.onlineUntil < renewBefore) {
        await db.session.updateMany({
          where: {
            id: session.id,
            OR: [{ onlineUntil: null }, { onlineUntil: { lt: renewBefore } }],
          },
          data: {
            onlineUntil: new Date(Math.min(expiresAt, now + presenceLifetimeMs)),
          },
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
          WHERE p."userId" = ${bikerId} AND ((NOT p."sosOnly" AND p."seenAt" > ${visibleSince(false)}) OR p."sosUntil" > now()) FOR SHARE OF p`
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
      const prefix = cursor?.match(/^([012])\./)?.[1];
      const cutoff = cursor ? readCursor(prefix ? cursor.slice(2) : cursor) : null;
      if (cursor && !cutoff) throw invalidCursor();
      // Finish chronological pages issued before ranked cursors were introduced.
      const ranked = !cursor || prefix !== undefined;
      const boundary = !cutoff
        ? Prisma.empty
        : prefix !== undefined
          ? Prisma.sql`WHERE (priority, "updatedAt", id) < (${Number(prefix)}, ${cutoff.at}, ${cutoff.id})`
          : Prisma.sql`WHERE ("updatedAt", id) < (${cutoff.at}, ${cutoff.id})`;
      const category = !kind
        ? Prisma.empty
        : kind === 'map'
          ? Prisma.sql`AND c."listingId" IS NULL`
          : Prisma.sql`AND c."listingId" IS NOT NULL`;
      return db.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            { id: string; updatedAt: Date; priority: number; unreadCount: number }[]
          >`
          WITH counts AS (SELECT c.id, count(*)::int AS n ${unreadMessages(userId)} GROUP BY c.id),
          inbox AS (
            SELECT c.id, c."updatedAt", coalesce(n,0) AS "unreadCount",
              CASE WHEN n > 0 THEN 2 WHEN c."messageCount" > 0 THEN 1 ELSE 0 END AS priority
            FROM listing_chats c LEFT JOIN counts ON counts.id=c.id
            WHERE (c."buyerId"=${userId} OR (c."sellerId"=${userId} AND c."messageCount">0)) AND c."messageCount" > CASE WHEN c."buyerId"=${userId} THEN c."buyerCleared" ELSE c."sellerCleared" END ${category}
          )
          SELECT * FROM inbox ${boundary}
          ORDER BY ${ranked ? Prisma.sql`priority DESC,` : Prisma.empty} "updatedAt" DESC, id DESC
          LIMIT ${limit + 1}`;
          const page = rows.slice(0, limit);
          const chats = await tx.listingChat.findMany({
            where: { id: { in: page.map((row) => row.id) } },
            select: chatFields,
          });
          const byId = new Map(chats.map((chat) => [chat.id, chat]));
          const [unread] = await tx.$queryRaw<{ listing: number; map: number }[]>`
          SELECT (count(*) FILTER (WHERE c."listingId" IS NOT NULL))::int AS listing,
                 (count(*) FILTER (WHERE c."listingId" IS NULL))::int AS map
          ${unreadMessages(userId)}`;
          const last = page.at(-1);
          return {
            unread,
            items: page.map((row) => ({
              ...summary(byId.get(row.id)!, userId),
              unreadCount: row.unreadCount,
            })),
            nextCursor:
              last && rows.length > limit
                ? (ranked ? last.priority + '.' : '') + cursorFor(last.updatedAt, last.id)
                : null,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    },
  );

  app.get<{ Params: { id: string }; Querystring: Paging & { after?: string; since?: number } }>(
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
      const { cursor, after, since, limit = 50 } = request.query;
      if ((cursor && after) || (since !== undefined && (cursor || after))) throw invalidCursor();
      return db.$transaction(
        async (tx) => {
          const chat = await tx.listingChat.findFirst({
            where: { id, OR: [membership(userId), { listingId: null, sellerId: userId }] },
            select: chatFields,
          });
          if (!chat) throw missingChat();
          const view = summary(chat, userId);
          const blocks = await tx.chatBlock.findMany({
            where: between(userId, view.otherUser.id),
            select: { ownerId: true },
          });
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
              AND: { sequence: { gt: view.clearedThrough } },
              ...(since !== undefined && { revision: { gt: since } }),
              ...(marker && {
                sequence: after ? { gt: marker.sequence } : { lt: marker.sequence },
              }),
            },
            select: messageFields,
            orderBy:
              since !== undefined ? { revision: 'asc' } : { sequence: after ? 'asc' : 'desc' },
            take: limit + 1,
          });
          const items = rows.slice(0, limit);
          const nextCursor = rows.length > limit ? items[limit - 1].id : null;
          return {
            conversation: {
              ...view,
              blockedByMe: blocks.some((b) => b.ownerId === userId),
              canSendMessages: view.canSendMessages && !blocks.length,
            },
            items: after || since !== undefined ? items : items.reverse(),
            nextCursor,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    },
  );

  const messageRoute = prefix + '/:id/messages/:messageId';
  const mutationSchema = {
    params: {
      type: 'object',
      required: ['id', 'messageId'],
      properties: { id: uuid, messageId: uuid },
    },
    response: { 200: messageRef, ...errors, 409: error },
  };
  app.patch<{ Params: MessageTarget; Body: EditMessage }>(
    messageRoute,
    {
      schema: {
        ...mutationSchema,
        operationId: 'editOwnChatMessage',
        body: {
          type: 'object',
          required: ['text', 'revision'],
          additionalProperties: false,
          properties: {
            text: { type: 'string', minLength: 1, maxLength: messageLength },
            revision,
          },
        },
      },
    },
    async (request) =>
      changeMessage(db, request.params, (await requireSession(db, request)).userId, request.body),
  );
  app.delete<{ Params: MessageTarget }>(
    messageRoute,
    { schema: { ...mutationSchema, operationId: 'deleteOwnChatMessage' } },
    async (request) =>
      changeMessage(db, request.params, (await requireSession(db, request)).userId),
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
        const { message, notification } = await db.$transaction((tx) =>
          appendChatMessage(tx, request.params.id, userId, request.body),
        );
        if (notification) await notifyChatRecipient(db, notification, request.log);
        return message;
      } catch (err) {
        if (err instanceof DraftError && err.statusCode === 429) reply.header('retry-after', '60');
        throw err;
      }
    },
  );
}
