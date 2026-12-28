const text = { type: 'string' } as const;
const date = { type: 'string', format: 'date-time' } as const;
export const uuid = { type: 'string', format: 'uuid' } as const;
export const messageLength = 2000;
export const revision = { type: 'integer', minimum: 0, maximum: 2147483647 } as const;
const cursor = { type: 'string', minLength: 1, maxLength: 512 } as const;

export const exchangePayers = ['none', 'proposer', 'seller'] as const;
export type ExchangeSnapshot = {
  listingId: string;
  title: string;
  imageUrl: string;
  payer: (typeof exchangePayers)[number];
  amount: number;
  currency: 'USD' | 'UAH' | 'EUR';
};
export const exchangeSchema = {
  type: 'object',
  required: ['listingId', 'title', 'imageUrl', 'payer', 'amount', 'currency'],
  properties: {
    listingId: text,
    title: text,
    imageUrl: text,
    payer: { type: 'string', enum: exchangePayers },
    amount: { type: 'number' },
    currency: { type: 'string', enum: ['USD', 'UAH', 'EUR'] },
  },
} as const;

export const messageSchema = {
  $id: 'ChatMessage',
  type: 'object',
  required: [
    'id',
    'senderId',
    'clientMessageId',
    'sequence',
    'text',
    'createdAt',
    'editedAt',
    'deletedAt',
    'revision',
  ],
  properties: {
    id: uuid,
    senderId: text,
    clientMessageId: uuid,
    sequence: { type: 'integer' },
    text,
    createdAt: date,
    exchange: { anyOf: [exchangeSchema, { type: 'null' }] },
    exchangeState: {
      type: 'string',
      enum: ['active', 'withdrawn', 'declined', null],
      nullable: true,
    },
    editedAt: { ...date, nullable: true },
    deletedAt: { ...date, nullable: true },
    revision,
  },
} as const;
export const messageRef = { $ref: 'ChatMessage#' } as const;

export const riderSchema = {
  type: 'object',
  required: ['id', 'nickname', 'online', 'avatarUrl'],
  properties: {
    id: text,
    nickname: text,
    online: { type: 'boolean' },
    avatarUrl: { type: 'string', nullable: true },
  },
} as const;

export const chatSchema = {
  $id: 'ListingConversation',
  type: 'object',
  required: [
    'id',
    'listing',
    'otherUser',
    'canSendMessages',
    'updatedAt',
    'lastMessage',
    'revision',
  ],
  properties: {
    id: uuid,
    listing: {
      type: 'object',
      nullable: true,
      required: ['id', 'title', 'imageUrl', 'status', 'isPremium'],
      properties: {
        id: text,
        title: text,
        imageUrl: text,
        isPremium: { type: 'boolean' },
        status: { type: 'string', enum: ['published', 'sold', 'archived'] },
      },
    },
    unreadCount: { type: 'integer', minimum: 0 },
    clearedThrough: { type: 'integer' },
    blockedByMe: { type: 'boolean' },
    canSendMessages: { type: 'boolean' },
    otherUser: riderSchema,
    onMap: { type: 'boolean' },
    updatedAt: date,
    revision,
    lastMessage: { anyOf: [messageRef, { type: 'null' }] },
  },
} as const;
export const chatRef = { $ref: 'ListingConversation#' } as const;
const pagingQuery = {
  type: 'object',
  properties: { cursor, limit: { type: 'integer', minimum: 1, maximum: 100 } },
  additionalProperties: false,
} as const;
export const listQuery = {
  ...pagingQuery,
  properties: { ...pagingQuery.properties, kind: { type: 'string', enum: ['listing', 'map'] } },
} as const;
export const messagesQuery = {
  ...pagingQuery,
  properties: { ...pagingQuery.properties, after: uuid, cursor: uuid, since: revision },
} as const;
const nextCursor = { type: 'string', nullable: true };
export const chatListSchema = {
  type: 'object',
  required: ['items', 'nextCursor', 'unread'],
  properties: {
    items: { type: 'array', items: chatRef },
    nextCursor,
    unread: {
      type: 'object',
      required: ['listing', 'map'],
      properties: { listing: { type: 'integer' }, map: { type: 'integer' } },
    },
  },
} as const;
export const historySchema = {
  type: 'object',
  required: ['conversation', 'items', 'nextCursor'],
  properties: { conversation: chatRef, items: { type: 'array', items: messageRef }, nextCursor },
} as const;
export const chatParams = { type: 'object', required: ['id'], properties: { id: uuid } } as const;
export const openBody = {
  type: 'object',
  required: ['listingId'],
  properties: { listingId: { type: 'string', minLength: 1, maxLength: 200 } },
  propertyNames: { enum: ['listingId'] },
} as const;
export const messageBody = {
  type: 'object',
  required: ['clientMessageId', 'text'],
  properties: {
    clientMessageId: uuid,
    text: { type: 'string', minLength: 1, maxLength: messageLength },
  },
  propertyNames: { enum: ['clientMessageId', 'text'] },
} as const;
