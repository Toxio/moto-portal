import { purgeListingPhotos } from './listing-photos.js';
import { validateMessengerPhone } from './phone.js';
import { gearChanges } from './gear.js';
import type { ListingStatus, Prisma, PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { requireSession } from './auth/session.js';
import {
  cursorFor,
  InvalidListingQuery,
  listingDto,
  listingSchema,
  mileageKmSchema,
  publicFields,
  readCursor,
} from './catalog.js';
import { DraftError } from './drafts/access.js';
import { cleanAnswer } from './drafts/data.js';
import {
  draftFieldsSchema,
  draftParams,
  versionBody,
  versionProperty,
  type DraftFields,
} from './drafts/schema.js';

const ownedFields = {
  ...publicFields,
  premiumRequests: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { state: true, reason: true },
  },
  allowTelegram: true,
  allowViber: true,
  contactName: true,
  publicEmail: true,
  phone: true,
  status: true,
  revision: true,
} satisfies Prisma.ListingSelect;
type OwnedRow = Prisma.ListingGetPayload<{ select: typeof ownedFields }>;

function ownedDto({
  status,
  revision,
  contactName,
  publicEmail,
  phone,
  premiumRequests,
  ...listing
}: OwnedRow) {
  return {
    ...listingDto(listing),
    premiumRequest: premiumRequests[0] ?? null,
    contactName,
    publicEmail,
    phone,
    status,
    version: revision,
  };
}

const ownerSchema = {
  ...listingSchema,
  $id: 'OwnedListing',
  required: [...listingSchema.required, 'status', 'version'],
  properties: {
    ...listingSchema.properties,
    contactName: { type: 'string', nullable: true },
    publicEmail: { type: 'string', nullable: true },
    allowTelegram: { type: 'boolean' },
    allowViber: { type: 'boolean' },
    phone: { type: 'string', nullable: true },
    status: { type: 'string', enum: ['published', 'sold', 'archived'] },
    premiumRequest: {
      type: 'object',
      nullable: true,
      required: ['state', 'reason'],
      properties: {
        state: { type: 'string', enum: ['pending', 'approved', 'rejected', 'closed'] },
        reason: { type: 'string', nullable: true },
      },
    },
    version: versionProperty,
  },
};

const { type: _type, descriptionReviewed: _reviewed, ...editableFields } = draftFieldsSchema.properties;
const patchSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['version'],
  properties: {
    version: versionProperty,
    status: { type: 'string', enum: ['published', 'sold', 'archived'] },
    fields: {
      type: 'object',
      minProperties: 1,
      additionalProperties: false,
      properties: { ...editableFields, mileageKm: mileageKmSchema },
    },
  },
};
type ListingPatch = {
  version: number;
  status?: ListingStatus;
  fields?: Omit<DraftFields, 'type' | 'mileageKm'> & { mileageKm?: number };
};

function invalidField(path: string, message: string): never {
  throw new DraftError(400, 'INVALID_LISTING', message, [{ path, message }]);
}

export function registerOwnerListings(app: FastifyInstance, db: PrismaClient) {
  app.addSchema(ownerSchema);
  const prefix = '/api/v1/me/listings';
  const item = { $ref: 'OwnedListing#' };
  const error = { $ref: 'ApiError#' };
  app.get<{ Querystring: { limit?: number; cursor?: string } }>(
    prefix,
    {
      schema: {
        operationId: 'listMyListings',
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            limit: { type: 'integer', minimum: 1, maximum: 100 },
            cursor: { type: 'string', minLength: 1, maxLength: 512 },
          },
        },
        response: {
          200: {
            type: 'object',
            required: ['items', 'nextCursor', 'total'],
            properties: {
              items: { type: 'array', items: item },
              total: { type: 'integer', minimum: 0 },
              nextCursor: { type: 'string', nullable: true },
            },
          },
          400: error,
          401: error,
        },
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      const { limit = 20, cursor } = request.query;
      const after = cursor ? readCursor(cursor) : null;
      if (cursor && !after) throw new InvalidListingQuery('Invalid cursor');
      const records = await db.listing.findMany({
        where: {
          ownerId,
          deletedAt: null,
          ...(after && {
            OR: [
              { publishedAt: { lt: after.at } },
              { publishedAt: after.at, id: { lt: after.id } },
            ],
          }),
        },
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        select: ownedFields,
      });
      const items = records.slice(0, limit);
      return {
        total: await db.listing.count({ where: { ownerId, deletedAt: null } }),
        items: items.map(ownedDto),
        nextCursor:
          records.length > limit
            ? cursorFor(items[limit - 1].publishedAt, items[limit - 1].id)
            : null,
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    prefix + '/:id/premium-request',
    {
      schema: {
        operationId: 'requestListingPremium',
        params: draftParams,
        response: { 200: item, 401: error, 403: error, 404: error, 409: error },
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      const { id } = request.params;
      return db.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ status: ListingStatus; isPremium: boolean }[]>`
          SELECT status, "isPremium" FROM listings
          WHERE id = ${id} AND "ownerId" = ${ownerId} AND "deletedAt" IS NULL FOR UPDATE`;
        if (!row) throw new DraftError(404, 'NOT_FOUND', 'Объявление не найдено.');
        if (row.status !== 'published' || row.isPremium)
          throw new DraftError(409, 'PREMIUM_UNAVAILABLE', 'Обновите список объявлений.');
        const pending = await tx.premiumRequest.findFirst({
          where: { listingId: id, state: 'pending' },
          select: { id: true },
        });
        if (!pending) {
          await tx.premiumRequest.create({ data: { listingId: id } });
          await tx.listing.update({ where: { id }, data: { revision: { increment: 1 } } });
        }
        return ownedDto(await tx.listing.findUniqueOrThrow({ where: { id }, select: ownedFields }));
      });
    },
  );

  app.patch<{ Params: { id: string }; Body: ListingPatch }>(
    prefix + '/:id',
    {
      schema: {
        operationId: 'updateMyListing',
        params: draftParams,
        body: patchSchema,
        response: { 200: item, 400: error, 401: error, 403: error, 404: error, 409: error },
      },
      preValidation: async (request) => {
        // Reject JSON null, booleans and numeric strings before Ajv coerces them.
        for (const key of ['price', 'year', 'mileageKm'] as const) {
          const value = request.body?.fields?.[key];
          if (value !== undefined && typeof value !== 'number') invalidField(key, 'Введите число.');
        }
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      const { id } = request.params;
      const { fields, status, version } = request.body;
      if (!fields && !status) invalidField('fields', 'Укажите изменения или новый статус.');
      const changes = fields ? cleanAnswer(fields, invalidField) : {};
      const stale = () =>
        new DraftError(409, 'STALE_LISTING', 'Объявление изменилось. Обновите список.');
      const updated = await db.$transaction(async (tx) => {
        const row = await tx.listing.findFirst({
          where: { id, ownerId, deletedAt: null },
          select: { type: true, gearKind: true, dealMode: true, revision: true, status: true, phone: true, allowViber: true, allowTelegram: true },
        });
        if (!row) throw new DraftError(404, 'NOT_FOUND', 'Объявление не найдено.');
        if (row.revision !== version) throw stale();
        validateMessengerPhone({
          phone: changes.phone === undefined ? row.phone : changes.phone,
          allowViber: changes.allowViber ?? row.allowViber,
          allowTelegram: changes.allowTelegram ?? row.allowTelegram,
        }, invalidField);
        if (row.type === 'gear')
          Object.assign(changes, await gearChanges(tx, row.gearKind, changes, invalidField));
        if (row.status === 'archived' && status === 'sold')
          invalidField('status', 'Объявление уже снято с публикации.');
        for (const key of ['motorcycle', 'model', 'year', 'mileageKm', 'category'] as const) {
          if (row.type !== 'motorcycle' && changes[key] !== undefined)
            invalidField(key, 'Поле доступно только для мотоциклов.');
        }
        if (
          row.type !== 'gear' &&
          (changes.gearKind !== undefined ||
            changes.gearSubtype !== undefined ||
            changes.gearGender !== undefined ||
            changes.gearSeason !== undefined ||
            changes.gearMaterial !== undefined ||
            changes.gearSizes !== undefined)
        )
          invalidField('gearSizes', 'Поле доступно только для экипировки.');
        if (row.type === 'motorcycle' && changes.brand === null)
          invalidField('brand', 'Проверьте марку.');
        if (
          row.type !== 'part' &&
          (changes.dealMode !== undefined ||
            changes.partKind !== undefined ||
            changes.negotiable !== undefined)
        )
          invalidField('dealMode', 'Поле доступно только для запчастей.');
        if ((changes.dealMode ?? row.dealMode) !== 'sale') {
          changes.price = 0;
          changes.negotiable = false;
        } else if (row.dealMode !== 'sale' && changes.price === undefined)
          invalidField('price', 'Укажите цену продажи.');
        if (
          row.type !== 'gear' &&
          changes.brand &&
          !(await tx.motorcycleBrand.findUnique({ where: { name: changes.brand } }))
        )
          invalidField('brand', 'Выберите марку из справочника.');
        if (
          changes.category &&
          !(await tx.motorcycleType.findUnique({ where: { id: changes.category } }))
        )
          invalidField('category', 'Выберите категорию мотоцикла.');
        if (changes.partId !== undefined) {
          if (row.type !== 'part') invalidField('partId', 'Поле доступно только для запчастей.');
          if (
            !(await tx.bikePart.findUnique({ where: { id: changes.partId }, select: { id: true } }))
          )
            invalidField('partId', 'Выберите деталь из справочника.');
        }
        const { condition, ...values } = changes;
        const { count } = await tx.listing.updateMany({
          where: { id, ownerId, revision: version, deletedAt: null },
          data: {
            ...values,
            condition: condition === 'for-parts' ? 'for_parts' : condition,
            status,
            revision: { increment: 1 },
          },
        });
        if (!count) throw stale();
        return ownedDto(await tx.listing.findUniqueOrThrow({ where: { id }, select: ownedFields }));
      });
      if (status && status !== 'published') await purgeListingPhotos(id);
      return updated;
    },
  );

  app.delete<{ Params: { id: string }; Body: { version: number } }>(
    prefix + '/:id',
    {
      schema: {
        operationId: 'removeMyListing',
        params: draftParams,
        body: versionBody,
        response: {
          204: { type: 'null' },
          400: error,
          401: error,
          403: error,
          404: error,
          409: error,
        },
      },
    },
    async (request, reply) => {
      const ownerId = (await requireSession(db, request)).user.id;
      const { id } = request.params;
      const result = await db.listing.updateMany({
        where: { id, ownerId, deletedAt: null, revision: request.body.version },
        data: { status: 'archived', deletedAt: new Date(), revision: { increment: 1 } },
      });
      if (!result.count) {
        const row = await db.listing.findFirst({
          where: { id, ownerId },
          select: { deletedAt: true },
        });
        if (!row) throw new DraftError(404, 'NOT_FOUND', 'Объявление не найдено.');
        if (!row.deletedAt)
          throw new DraftError(409, 'STALE_LISTING', 'Объявление изменилось. Обновите список.');
      }
      await purgeListingPhotos(id);
      return reply.code(204).send();
    },
  );
}
