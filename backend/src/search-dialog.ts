import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Prisma, PrismaClient, SearchDialog } from '@prisma/client';
import { conditions, currencies, searchListings, types } from './catalog.js';
import {
  applyAction,
  applyText,
  normalizeCriteria,
  responseOptions,
  SearchInputError,
  type DialogFilters,
} from './search-dialog-filters.js';

const route = '/api/v1/search-dialog';
const cookieName = 'la_moto_search';
const week = 7 * 24 * 60 * 60;
const text = { type: 'string' } as const;
const integer = { type: 'integer', minimum: 0 } as const;
const filterProps = {
  q: text,
  type: { ...text, enum: types },
  condition: { ...text, enum: conditions },
  currency: { ...text, enum: currencies },
  brand: text,
  city: text,
  minPrice: { type: 'number' },
  maxPrice: { type: 'number' },
  maxMileageKm: integer,
} satisfies Record<keyof DialogFilters, object>;
const publicMessage = {
  type: 'object',
  required: ['text', 'reply'],
  properties: { text, reply: text },
};
const dialogSchema = {
  $id: 'SearchDialog',
  type: 'object',
  required: [
    'version',
    'filters',
    'messages',
    'prompt',
    'suggestions',
    'items',
    'nextCursor',
    'total',
  ],
  properties: {
    version: integer,
    filters: { type: 'object', properties: filterProps },
    messages: { type: 'array', items: publicMessage },
    prompt: text,
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        required: ['label', 'action'],
        properties: { label: text, action: text },
      },
    },
    items: { type: 'array', items: { $ref: 'Listing#' } },
    total: { type: 'integer', minimum: 0 },
    nextCursor: { type: 'string', nullable: true },
  },
};
const response = {
  200: { $ref: 'SearchDialog#' },
  400: { $ref: 'ApiError#' },
  403: { $ref: 'ApiError#' },
  409: { $ref: 'ApiError#' },
};
const writeSchema = {
  type: 'object',
  required: ['version', 'clientMessageId'],
  additionalProperties: false,
  properties: {
    version: integer,
    clientMessageId: { type: 'string', format: 'uuid' },
    text: { type: 'string', minLength: 1, maxLength: 200 },
    action: { type: 'string', minLength: 1, maxLength: 80 },
  },
  oneOf: [{ required: ['text'] }, { required: ['action'] }],
};
type Body = { version: number; clientMessageId: string; text?: string; action?: string };
type Turn = { id: string; input: string; text: string; reply: string };
type State = { version: number; filters: DialogFilters; turns: Turn[] };
const empty = (): State => ({ version: 0, filters: {}, turns: [] });
function unpack(row: SearchDialog): State {
  return {
    version: row.version,
    filters: normalizeCriteria(row.filters as DialogFilters),
    turns: row.turns as Turn[],
  };
}
function identity(request: FastifyRequest, reply: FastifyReply, renew = false) {
  reply.header('cache-control', 'private, no-store');
  const current = request.headers.cookie?.match(
    /(?:^|;\s*)la_moto_search=([\da-f]{64})(?:;|$)/,
  )?.[1];
  const token = (!renew && current) || randomBytes(32).toString('hex');
  // The browser refreshes the lifetime on use. Only a digest reaches the database.
  const secure = process.env.NODE_ENV === 'production' || request.protocol === 'https';
  if (renew) reply.removeHeader('set-cookie');
  reply.header(
    'set-cookie',
    `${cookieName}=${token}; Path=${route}; HttpOnly; SameSite=Strict; Max-Age=${week}${secure ? '; Secure' : ''}`,
  );
  return createHash('sha256').update(token).digest('hex');
}

async function view(db: Prisma.TransactionClient, state: State, cursor?: string) {
  const { version, filters, turns } = state;
  const results = !Object.keys(filters).length
    ? { items: [], total: 0, nextCursor: null }
    : await searchListings(db, { ...filters, limit: 6, cursor });
  return {
    version,
    filters,
    messages: turns.map(({ text, reply }) => ({ text, reply })),
    ...responseOptions(state.filters, results.items.length > 0),
    ...results,
  };
}
function failure(
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
) {
  return reply.code(status).send({ code, message, requestId: request.id });
}

export function registerSearchDialog(app: FastifyInstance, db: PrismaClient) {
  app.addSchema(dialogSchema);
  app.get<{ Querystring: { cursor?: string } }>(
    route,
    {
      schema: {
        operationId: 'getSearchDialog',
        querystring: {
          type: 'object',
          properties: { cursor: { type: 'string', minLength: 1, maxLength: 512 } },
          additionalProperties: false,
        },
        response,
      },
    },
    async (request, reply) => {
      const id = identity(request, reply);
      const row = await db.searchDialog.findUnique({ where: { id } });
      if (row && row.expiresAt.getTime() <= Date.now()) {
        identity(request, reply, true);
        return view(db, empty());
      }
      return view(db, row ? unpack(row) : empty(), request.query.cursor);
    },
  );
  app.post<{ Body: Body }>(
    route + '/messages',
    { schema: { operationId: 'answerSearchDialog', body: writeSchema, response } },
    async (request, reply) => {
      if (request.headers['sec-fetch-site'] === 'cross-site')
        return failure(request, reply, 403, 'FORBIDDEN', 'Недопустимый источник запроса.');
      const id = identity(request, reply);
      const { clientMessageId, version, action } = request.body;
      const input = action ? 'action:' + action : 'text:' + request.body.text;
      const expiresAt = new Date(Date.now() + week * 1000);
      try {
        return await db.$transaction(async (tx) => {
          // A GET never creates a row. Serialize simultaneous first turns and writes from other tabs.
          await tx.$executeRaw`INSERT INTO "search_dialogs" ("id","expiresAt") VALUES (${id},${expiresAt}) ON CONFLICT ("id") DO NOTHING`;
          const [row] = await tx.$queryRaw<
            SearchDialog[]
          >`SELECT * FROM "search_dialogs" WHERE id = ${id} FOR UPDATE`;
          const state = unpack(row);
          if (row.expiresAt.getTime() <= Date.now()) throw new StaleDialog();
          const replay = state.turns.find((turn) => turn.id === clientMessageId);
          if (replay) {
            if (replay.input !== input) throw new StaleDialog();
            return view(tx, state);
          }
          if (version !== state.version) throw new StaleDialog();
          let filters: DialogFilters;
          let label: string;
          if (action) {
            ({ filters, label } = applyAction(state.filters, action));
          } else {
            const [brands, cities] = await Promise.all([
              tx.listing.groupBy({
                by: ['brand'],
                where: { status: 'published', brand: { not: null } },
              }),
              tx.listing.groupBy({ by: ['city'], where: { status: 'published' } }),
            ]);
            label = request.body.text!.trim();
            filters = applyText(
              state.filters,
              label,
              brands.flatMap((b) => (b.brand ? [b.brand] : [])),
              cities.map((c) => c.city),
            );
          }
          const updated = await view(tx, { version: version + 1, filters, turns: [] });
          const history = action === 'reset' ? [] : state.turns.slice(-19);
          const turns = [
            ...history,
            { id: clientMessageId, input, text: label, reply: updated.prompt },
          ];
          await tx.searchDialog.update({
            where: { id },
            data: { version: updated.version, filters, turns, expiresAt },
          });
          return { ...updated, messages: turns.map(({ text, reply }) => ({ text, reply })) };
        });
      } catch (error) {
        if (error instanceof SearchInputError)
          return failure(request, reply, 400, 'INVALID_SEARCH_MESSAGE', error.message);
        if (error instanceof StaleDialog)
          return failure(
            request,
            reply,
            409,
            'STALE_SEARCH_DIALOG',
            'Диалог изменился. Загрузите его снова.',
          );
        throw error;
      }
    },
  );

  // Expiry is also checked on every read/write, independent of the cleanup schedule.
  let cleanup: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    cleanup ??= db.searchDialog
      .deleteMany({ where: { expiresAt: { lte: new Date() } } })
      .catch(() => app.log.warn('Search session cleanup will retry'))
      .finally(() => {
        cleanup = undefined;
      });
  }, 3600_000).unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await cleanup;
  });
}
class StaleDialog extends Error {}
