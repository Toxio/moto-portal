import type { FastifyInstance } from 'fastify';
import type { Currency, PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { cursorFor, readCursor } from './catalog.js';
import { exchangePayers, exchangeSchema, type ExchangeSnapshot, uuid } from './chat-schemas.js';
import { DraftError } from './drafts/access.js';
import { notifyChatRecipient } from './chat-push.js';
import { appendChatMessage } from './listing-chats.js';

const text = { type: 'string' } as const;
const idSchema = { ...text, minLength: 1, maxLength: 200 };
const params = { type: 'object', properties: { id: idSchema }, required: ['id'] };
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 429].map((n) => [n, { $ref: 'ApiError#' }]),
);
const chatResult = { type: 'object', properties: { chatId: uuid }, required: ['chatId'] };
const privatePath = '/api/v1/me/exchange-offers';
const published = {
  type: 'motorcycle',
  status: 'published',
  source: null,
  deletedAt: null,
  ownerId: { not: null },
} as const;
const unavailable = () =>
  new DraftError(404, 'OFFER_UNAVAILABLE', 'Предложение обмена недоступно.');
type Input = {
  targetId: string;
  offeredId: string;
  requestKey: string;
  editId?: string;
  payer: ExchangeSnapshot['payer'];
  amount: number;
  currency: Currency;
};
type LockedBike = {
  id: string;
  ownerId: string;
  title: string;
  imageUrl: string;
  currency: Currency;
};

export function registerExchangeOffers(app: FastifyInstance, db: PrismaClient) {
  app.get(
    '/api/v1/me/exchange-motorcycles',
    {
      schema: {
        operationId: 'myExchangeMotorcycles',
        response: {
          200: {
            type: 'object',
            required: ['items'],
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['id', 'title', 'imageUrl'],
                  properties: { id: text, title: text, imageUrl: text },
                },
              },
            },
          },
          ...errors,
        },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      return {
        items: await db.listing.findMany({
          where: { ...published, ownerId: userId },
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
          select: { id: true, title: true, imageUrl: true },
        }),
      };
    },
  );
  app.get<{ Params: { id: string }; Querystring: { cursor?: string; mine?: boolean } }>(
    '/api/v1/listings/:id/exchange-offers',
    {
      schema: {
        operationId: 'listExchangeOffers',
        params,
        querystring: {
          type: 'object',
          properties: { cursor: { type: 'string', minLength: 1, maxLength: 512 }, mine: { type: 'boolean' } },
          additionalProperties: false,
        },
        response: {
          200: {
            type: 'object',
            required: ['items', 'nextCursor'],
            properties: {
              items: {
                type: 'array',
                items: {
                  ...exchangeSchema,
                  required: [...exchangeSchema.required, 'id', 'proposerId'],
                  properties: { ...exchangeSchema.properties, id: uuid, proposerId: text },
                },
              },
              nextCursor: { type: 'string', nullable: true },
            },
          },
          ...errors,
        },
      },
    },
    async (req) => {
      const cut = req.query.cursor ? readCursor(req.query.cursor) : null;
      if (req.query.cursor && !cut)
        throw new DraftError(400, 'INVALID_CURSOR', 'Некорректный курсор.');
      const senderId = req.query.mine ? (await requireSession(db, req)).userId : undefined;
      const rows = await db.chatMessage.findMany({
        where: {
          senderId,
          chat: { listingId: req.params.id, listing: { ...published, motorcycle: { path: ['terms'], array_contains: ['Возможен обмен'] } } },
          offeredListing: published,
          exchangeState: 'active',
          deletedAt: null,
          ...(cut && {
            OR: [{ createdAt: { lt: cut.at } }, { createdAt: cut.at, id: { lt: cut.id } }],
          }),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: req.query.mine ? undefined : 7,
        select: {
          id: true,
          createdAt: true,
          senderId: true,
          exchange: true,
          offeredListing: { select: { title: true, imageUrl: true } },
        },
      });
      const page = req.query.mine ? rows : rows.slice(0, 6);
      return {
        items: page.map((row) => ({
          ...(row.exchange as ExchangeSnapshot),
          ...row.offeredListing,
          id: row.id,
          proposerId: row.senderId,
        })),
        nextCursor: rows.length > page.length ? cursorFor(page[5].createdAt, page[5].id) : null,
      };
    },
  );

  app.post<{ Body: Input }>(
    privatePath,
    {
      schema: {
        operationId: 'proposeMotorcycleExchange',
        body: {
          type: 'object',
          required: ['targetId', 'offeredId', 'requestKey', 'payer', 'amount', 'currency'],
          additionalProperties: false,
          properties: {
            targetId: idSchema,
            offeredId: idSchema,
            requestKey: uuid,
            editId: uuid,
            payer: { type: 'string', enum: exchangePayers },
            amount: { type: 'number', minimum: 0, maximum: 9999999999.99 },
            currency: { type: 'string', enum: ['USD', 'UAH', 'EUR'] },
          },
        },
        response: { 200: chatResult, ...errors },
      },
      preValidation: async (req) => {
        if (typeof req.body?.amount !== 'number')
          throw new DraftError(400, 'INVALID_SUPPLEMENT', 'Проверьте сумму доплаты.');
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const { targetId, offeredId, requestKey, payer, amount, currency } = req.body;
      if ((payer === 'none') !== (amount === 0) || Number(amount.toFixed(2)) !== amount)
        throw new DraftError(400, 'INVALID_SUPPLEMENT', 'Проверьте сумму доплаты.');
      const { chatId, notification } = await db.$transaction(async (tx) => {
        const bikes = await tx.$queryRaw<
          LockedBike[]
        >`SELECT id,"ownerId",title,"imageUrl",currency FROM listings
        WHERE id IN (${targetId},${offeredId}) AND type='motorcycle' AND status='published' AND source IS NULL AND "deletedAt" IS NULL AND "ownerId" IS NOT NULL 
        AND (id <> ${targetId} OR motorcycle->'terms' @> '["Возможен обмен"]'::jsonb)
        ORDER BY id FOR SHARE`;
        const target = bikes.find((b) => b.id === targetId),
          offered = bikes.find((b) => b.id === offeredId);
        if (!target || !offered || offered.ownerId !== userId || target.ownerId === userId)
          throw unavailable();
        await tx.listingChat.createMany({
          data: [{ listingId: targetId, buyerId: userId, sellerId: target.ownerId }],
          skipDuplicates: true,
        });
        const chat = await tx.listingChat.findUniqueOrThrow({
          where: { listingId_buyerId: { listingId: targetId, buyerId: userId } },
          select: { id: true },
        });
        const snapshot: ExchangeSnapshot = {
          listingId: offered.id,
          title: offered.title,
          imageUrl: offered.imageUrl,
          payer,
          amount,
          currency: payer === 'none' ? target.currency : currency,
        };
        if (req.body.editId) {
          const updated = await tx.listingChat.update({
            where: { id: chat.id },
            data: { revision: { increment: 1 } },
            select: { revision: true },
          });
          const changed = await tx.chatMessage.updateMany({
            where: {
              id: req.body.editId,
              chatId: chat.id,
              senderId: userId,
              offeredListingId: offeredId,
              exchangeState: 'active',
              deletedAt: null,
            },
            data: { exchange: snapshot, editedAt: new Date(), revision: updated.revision },
          });
          if (!changed.count) throw unavailable();
          return { chatId: chat.id, notification: null };
        }
        const { notification } = await appendChatMessage(
          tx,
          chat.id,
          userId,
          { clientMessageId: requestKey, text: 'Обмен · ' + offered.title },
          snapshot,
        );
        return { chatId: chat.id, notification };
      });
      if (notification) await notifyChatRecipient(db, notification, req.log);
      return { chatId };
    },
  );
  async function participant(id: string, userId: string) {
    const row = await db.chatMessage.findFirst({
      where: {
        id,
        exchangeState: { not: null },
        deletedAt: null,
        chat: { OR: [{ buyerId: userId }, { sellerId: userId }] },
      },
      select: { chatId: true, senderId: true },
    });
    if (!row) throw unavailable();
    return row;
  }
  app.get<{ Params: { id: string } }>(
    privatePath + '/:id/conversation',
    {
      schema: {
        operationId: 'exchangeConversation',
        params,
        response: { 200: chatResult, ...errors },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      return { chatId: (await participant(req.params.id, userId)).chatId };
    },
  );
  app.post<{ Params: { id: string } }>(
    privatePath + '/:id/close',
    {
      schema: {
        operationId: 'closeExchangeOffer',
        params,
        response: { 200: { type: 'object', properties: {} }, ...errors },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const { chatId, senderId } = await participant(req.params.id, userId);
      await db.$transaction(async (tx) => {
        const [chat] = await tx.$queryRaw<
          { revision: number }[]
        >`SELECT revision FROM listing_chats WHERE id=${chatId} FOR UPDATE`;
        if (!chat) throw unavailable();
        const changed = await tx.chatMessage.updateMany({
          where: { id: req.params.id, exchangeState: 'active', deletedAt: null },
          data: {
            revision: chat.revision + 1,
            exchangeState: userId === senderId ? 'withdrawn' : 'declined',
          },
        });
        if (changed.count)
          await tx.listingChat.update({
            where: { id: chatId },
            data: { revision: { increment: 1 } },
          });
      });
      return {};
    },
  );
}
