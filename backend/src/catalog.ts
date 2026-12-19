import { publicPhotoUrl } from './listing-photos.js';
import { exchangeRates } from './exchange-rates.js';
import { listingSearchExpression, motorcycleSearchNames } from './motorcycle-search-names.js';
import { telegramChatUrl, viberChatUrl } from './phone.js';
import { contentLanguage, translated } from './language.js';
import { gearProperties, type GearFields } from './gear.js';
import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@prisma/client';

import { motorcycleSchema, registerMotorcycleCatalog } from './motorcycles.js';
export const types = ['motorcycle', 'part', 'gear'] as const;
export const conditions = ['new', 'used', 'for-parts'] as const;
export const currencies = ['UAH', 'EUR', 'USD'] as const;
export const partSaleProperties = {
  dealMode: { type: 'string', enum: ['sale', 'exchange', 'free'] },
  partKind: { type: 'string', enum: ['original', 'aftermarket'] },
  negotiable: { type: 'boolean' },
} as const;
export const mileageKmSchema = { type: 'integer', minimum: 0, maximum: 9_999_999 } as const;

export type ListingFilters = GearFields & {
  q?: string;
  qAlt?: string;
  type?: (typeof types)[number];
  category?: string;
  condition?: (typeof conditions)[number];
  currency?: (typeof currencies)[number];
  year?: number;
  minYear?: number;
  maxYear?: number;
  brand?: string;
  model?: string;
  city?: string;
  partId?: string;
  partKind?: (typeof partSaleProperties.partKind.enum)[number];
  dealMode?: (typeof partSaleProperties.dealMode.enum)[number];
  negotiable?: boolean;
  minPrice?: number;
  maxPrice?: number;
  maxMileageKm?: number;
  isPremium?: boolean;
  cursor?: string;
  limit?: number;
};

const text = { type: 'string' } as const;
const term = { type: 'string', minLength: 1, maxLength: 200 } as const;
const price = { type: 'number', minimum: 0, maximum: 9999999999.99 } as const;
const year = { type: 'integer', minimum: 1800, maximum: 9999 } as const;
const nullableCursor = { type: 'string', nullable: true } as const;
const enumeration = (values: readonly string[]) => ({ type: 'string', enum: values });

const querySchema = {
  type: 'object',
  properties: {
    ...gearProperties,
    q: term,
    qAlt: term,
    type: enumeration(types),
    category: term,
    condition: enumeration(conditions),
    currency: enumeration(currencies),
    brand: term,
    model: term,
    city: term,
    partId: term,
    ...partSaleProperties,
    year,
    minYear: year,
    maxYear: year,
    minPrice: price,
    maxPrice: price,
    maxMileageKm: mileageKmSchema,
    isPremium: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    cursor: { type: 'string', minLength: 1, maxLength: 512 },
  },
  additionalProperties: false,
} as const;

export const listingSchema = {
  $id: 'Listing',
  type: 'object',
  properties: {
    id: text,
    type: enumeration(types),
    title: text,
    description: text,
    price,
    currency: enumeration(currencies),
    condition: enumeration(conditions),
    category: term,
    brand: text,
    model: text,
    year,
    ...gearProperties,
    motorcycle: motorcycleSchema,
    mileageKm: mileageKmSchema,
    city: text,
    imageUrl: text,
    imageUrls: { type: 'array', items: text },
    partId: text,
    ...partSaleProperties,
    isPremium: { type: 'boolean' },
    source: text,
    sourceLabel: { type: 'object', required: ['ru', 'uk'], properties: { ru: text, uk: text } },
    createdAt: { type: 'string', format: 'date-time' },
  },
  required: [
    'id',
    'type',
    'title',
    'description',
    'price',
    'currency',
    'condition',
    'city',
    'imageUrl',
    'imageUrls',
    'isPremium',
    'createdAt',
  ],
  additionalProperties: false,
} as const;

// Keep private columns out of public queries, including the owner's identity.
export const publicFields = {
  id: true,
  type: true,
  title: true,
  description: true,
  price: true,
  currency: true,
  brand: true,
  model: true,
  year: true,
  gearKind: true,
  gearSubtype: true,
  gearGender: true,
  gearSeason: true,
  gearMaterial: true,
  gearSizes: true,
  motorcycle: true,
  mileageKm: true,
  condition: true,
  category: true,
  partId: true,
  dealMode: true,
  partKind: true,
  negotiable: true,
  city: true,
  imageUrl: true,
  imageUrls: true,
  isPremium: true,
  source: true,
  sourceLabel: { select: { name: true, nameUk: true } },
  createdAt: true,
  publishedAt: true,
} as const satisfies Prisma.ListingSelect;

type PublicListingRow = Prisma.ListingGetPayload<{ select: typeof publicFields }>;
// PostgreSQL returns the persisted enum label in raw queries; Prisma maps it in findFirst.
type ListingRow = Omit<PublicListingRow, 'condition'> & {
  condition: PublicListingRow['condition'] | 'for-parts';
};

export function listingDto(row: ListingRow) {
  const {
    publishedAt: _publishedAt,
    sourceLabel,
    brand,
    model,
    year,
    gearKind,
    gearSubtype,
    gearGender,
    gearSeason,
    gearMaterial,
    gearSizes,
    motorcycle,
    mileageKm,
    category,
    partId,
    dealMode,
    partKind,
    negotiable,
    ...fields
  } = row;
  return {
    ...fields,
    source: row.source ?? 'manual',
    ...(sourceLabel && {
      sourceLabel: { ru: sourceLabel.name, uk: sourceLabel.nameUk || sourceLabel.name },
    }),
    ...(row.type === 'part' && { dealMode, negotiable, ...(partKind && { partKind }) }),
    ...(row.type === 'gear' && {
      ...(gearKind && { gearKind }),
      ...(gearGender && { gearGender }),
      ...(gearSubtype && { gearSubtype }),
      ...(gearSeason && { gearSeason }),
      ...(gearMaterial && { gearMaterial }),
      gearSizes,
    }),
    ...(motorcycle && { motorcycle }),
    price: row.price.toNumber(),
    imageUrls: row.imageUrls.length ? row.imageUrls : [row.imageUrl],
    createdAt: row.createdAt.toISOString(),
    condition: row.condition === 'for_parts' ? 'for-parts' : row.condition,
    ...(brand !== null && { brand }),
    ...(model !== null && { model }),
    ...(year !== null && { year }),
    ...(mileageKm !== null && { mileageKm }),
    ...(category !== null && { category }),
    ...(partId !== null && { partId }),
  };
}

function publicListingDto(row: ListingRow) {
  const listing = listingDto(row);
  return {
    ...listing,
    imageUrl: publicPhotoUrl(listing.imageUrl),
    imageUrls: listing.imageUrls.map(publicPhotoUrl),
  };
}

export function cursorFor(at: Date, id: string) {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}

export function readCursor(value: string) {
  try {
    const pair: unknown = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const [date, id] = pair;
    if (typeof date !== 'string' || typeof id !== 'string' || !id.length) return null;
    const at = new Date(date);
    if (at.toISOString() !== date || cursorFor(at, id) !== value) return null;
    return { at, id };
  } catch {
    return null;
  }
}

// All column names come exclusively from the public projection above.
const publicColumns = Prisma.join(
  Object.keys(publicFields)
    .filter((key) => key !== 'sourceLabel')
    .map((key) => Prisma.raw('"' + key + '"')),
);

export class InvalidListingQuery extends Error {}

export async function searchListings(
  db: Prisma.TransactionClient,
  q: ListingFilters = {},
  { assessProductMatch = false } = {},
) {
  const predicates = [Prisma.sql`status = 'published'`];
  // Existing sessions finish their chronological feed using the original date/id cursor.
  const tier = q.cursor?.match(/^(premium|regular)\./)?.[1];
  const cursor = q.cursor ? readCursor(tier ? q.cursor.slice(tier.length + 1) : q.cursor) : null;
  if (q.cursor && !cursor) throw new InvalidListingQuery('Invalid cursor');
  const ranked = !cursor || !!tier;
  if ((q.minPrice !== undefined || q.maxPrice !== undefined) && !q.currency)
    throw new InvalidListingQuery('Select a currency for the price filter');
  if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice)
    throw new InvalidListingQuery('Minimum price exceeds maximum price');

  if (q.type) predicates.push(Prisma.sql`type = ${q.type}::"ListingType"`);
  if (q.category) predicates.push(Prisma.sql`category = ${q.category}`);
  if (q.condition) predicates.push(Prisma.sql`condition = ${q.condition}::"ListingCondition"`);
  if (q.currency && q.minPrice === undefined && q.maxPrice === undefined) predicates.push(Prisma.sql`currency = ${q.currency}::"Currency"`);
  if (q.minPrice !== undefined || q.maxPrice !== undefined)
    predicates.push(Prisma.sql`"dealMode" = 'sale'`);
  if (q.minYear !== undefined && q.maxYear !== undefined && q.minYear > q.maxYear)
    throw new InvalidListingQuery('Minimum year exceeds maximum year');
  if (q.minYear === undefined && q.maxYear === undefined && q.year !== undefined)
    predicates.push(Prisma.sql`year = ${q.year}`);
  if (q.minYear !== undefined) predicates.push(Prisma.sql`year >= ${q.minYear}`);
  if (q.maxYear !== undefined) predicates.push(Prisma.sql`year <= ${q.maxYear}`);
  if (q.dealMode || q.partKind || q.negotiable !== undefined) {
    predicates.push(Prisma.sql`type = 'part'`);
    if (q.dealMode) predicates.push(Prisma.sql`"dealMode" = ${q.dealMode}::"DealMode"`);
    if (q.partKind) predicates.push(Prisma.sql`"partKind" = ${q.partKind}::"PartKind"`);
    if (q.negotiable !== undefined) predicates.push(Prisma.sql`negotiable = ${q.negotiable}`);
  }
  if (
    q.gearKind ||
    q.gearSubtype ||
    q.gearGender ||
    q.gearSeason ||
    q.gearMaterial ||
    q.gearSizes?.length
  ) {
    predicates.push(Prisma.sql`type = 'gear'`);
    if (q.gearKind) predicates.push(Prisma.sql`"gearKind" = ${q.gearKind}`);
    if (q.gearSubtype) predicates.push(Prisma.sql`"gearSubtype" = ${q.gearSubtype}`);
    if (q.gearGender) predicates.push(Prisma.sql`"gearGender" = ${q.gearGender}`);
    if (q.gearSeason) predicates.push(Prisma.sql`"gearSeason" = ${q.gearSeason}`);
    if (q.gearMaterial) predicates.push(Prisma.sql`"gearMaterial" = ${q.gearMaterial}`);
    if (q.gearSizes?.length)
      predicates.push(Prisma.sql`"gearSizes" && ARRAY[${Prisma.join(q.gearSizes)}]::text[]`);
  }
  if (q.partId) predicates.push(Prisma.sql`"partId" = ${q.partId}`);
  if (q.isPremium !== undefined) predicates.push(Prisma.sql`"isPremium" = ${q.isPremium}`);
  if (q.brand) predicates.push(Prisma.sql`lower(brand) IN (${Prisma.join(motorcycleSearchNames(q.brand).map(name => name.toLowerCase()))})`);
  if (q.model) {
    const expression = listingSearchExpression(q.model);
    predicates.push(Prisma.sql`(lower(model) = lower(${q.model.trim()}) OR
      to_tsvector('simple', regexp_replace(coalesce(nullif(trim(model), ''), title), '[^[:alnum:]]+', ' ', 'g'))
        @@ to_tsquery('simple', ${expression}))`);
  }
  if (q.city) predicates.push(Prisma.sql`lower(city) = lower(${q.city.trim()})`);
  if (q.currency && (q.minPrice !== undefined || q.maxPrice !== undefined)) {
    const rates = await exchangeRates();
    const listingRate = Prisma.sql`CASE currency WHEN 'USD' THEN ${String(rates.USD)}::numeric WHEN 'EUR' THEN ${String(rates.EUR)}::numeric ELSE 1 END`;
    const inHryvnias = Prisma.sql`price * (${listingRate})`;
    const selectedRate = Prisma.sql`${String(rates[q.currency])}::numeric`;
    if (q.minPrice !== undefined)
      predicates.push(Prisma.sql`${inHryvnias} >= ${String(q.minPrice)}::numeric * ${selectedRate}`);
    if (q.maxPrice !== undefined)
      predicates.push(Prisma.sql`${inHryvnias} <= ${String(q.maxPrice)}::numeric * ${selectedRate}`);
  }
  // The database allows a known odometer reading only for a motorcycle.
  if (q.maxMileageKm !== undefined) predicates.push(Prisma.sql`"mileageKm" <= ${q.maxMileageKm}`);

  let productMatchCount = Prisma.empty;
  if (q.q !== undefined) {
    // Prefixes allow partial model names. Only literal word tokens enter the tsquery grammar.
    const primary = listingSearchExpression(q.q);
    const alternate = q.qAlt && listingSearchExpression(q.qAlt);
    const expression = primary && alternate ? `(${primary}) | (${alternate})` : primary;
    if (!expression) return { items: [], total: 0, nextCursor: null };
    if (assessProductMatch) {
      // Evaluate the same token/alias expression on product identity across all pages.
      productMatchCount = Prisma.sql`, bool_or(to_tsvector('simple', regexp_replace(
        concat_ws(' ', title, brand, model, year, city), '[^[:alnum:]]+', ' ', 'g'
      )) @@ to_tsquery('simple', ${expression})) AS "hasProductMatch"`;
    }
    predicates.push(Prisma.sql`
      to_tsvector('simple', regexp_replace(
        concat_ws(' ', title, brand, model, year, city, description), '[^[:alnum:]]+', ' ', 'g'
      ))
      @@ to_tsquery('simple', ${expression})
    `);
  }

  const limit = q.limit ?? 20;
  const where = Prisma.join(predicates, ' AND ');
  const [{ total, hasProductMatch }] = await db.$queryRaw<
    { total: number; hasProductMatch?: boolean | null }[]
  >`SELECT count(*)::int AS total ${productMatchCount} FROM listings WHERE ${where}`;
  const boundary = cursor
    ? tier
      ? Prisma.sql`AND ("isPremium", "publishedAt", id) < (${tier === 'premium'}, ${cursor.at}, ${cursor.id})`
      : Prisma.sql`AND ("publishedAt", id) < (${cursor.at}, ${cursor.id})`
    : Prisma.empty;
  const rows = await db.$queryRaw<ListingRow[]>`
    SELECT ${publicColumns}, (
      SELECT json_build_object('name', label.name, 'nameUk', label."nameUk")
      FROM "ListingSourceLabel" label WHERE label.id = listings.source
    ) AS "sourceLabel"
    FROM listings
    WHERE ${where} ${boundary}
    ORDER BY ${ranked ? Prisma.sql`"isPremium" DESC,` : Prisma.empty} "publishedAt" DESC, id DESC
    LIMIT ${limit + 1}
  `;
  const more = rows.length > limit;
  if (more) rows.pop();
  const last = rows.at(-1);
  let nextCursor: string | null = null;
  if (more && last) {
    nextCursor = cursorFor(last.publishedAt, last.id);
    if (ranked) nextCursor = (last.isPremium ? 'premium.' : 'regular.') + nextCursor;
  }
  return {
    total,
    ...(assessProductMatch && { hasProductMatch: !!hasProductMatch }),
    items: rows.map(publicListingDto),
    nextCursor,
  };
}

export function registerCatalog(app: FastifyInstance, db: PrismaClient) {
  const entries = {
    type: 'array',
    items: {
      type: 'object',
      required: ['id', 'name', 'kinds', 'value'],
      properties: { id: text, name: text, value: text, kinds: { type: 'array', items: text } },
    },
  };
  app.get(
    '/api/v1/gear-dictionaries',
    {
      schema: {
        operationId: 'gearDictionaries',
        response: {
          200: {
            type: 'object',
            required: ['brands', 'materials'],
            properties: { brands: entries, materials: entries },
          },
        },
      },
    },
    async (request, reply) => {
      const lang = contentLanguage(request, reply);
      const [brands, materials] = await Promise.all([
        db.gearBrand.findMany({ orderBy: { name: 'asc' } }),
        db.gearMaterial.findMany({ orderBy: { name: 'asc' } }),
      ]);
      const present = (row: (typeof brands)[number]) => ({
        ...row,
        value: row.name,
        name: translated(lang, row.name, row.nameUk),
      });
      return { brands: brands.map(present), materials: materials.map(present) };
    },
  );
  registerMotorcycleCatalog(app, db);
  app.addSchema(listingSchema);
  const listing = { $ref: 'Listing#' };
  const error = { $ref: 'ApiError#' };
  app.get<{ Querystring: ListingFilters }>(
    '/api/v1/listings',
    {
      schema: {
        operationId: 'listListings',
        querystring: querySchema,
        response: {
          200: {
            type: 'object',
            required: ['items', 'nextCursor', 'total'],
            properties: {
              items: { type: 'array', items: listing },
              total: { type: 'integer', minimum: 0 },
              nextCursor: nullableCursor,
            },
          },
          400: error,
        },
      },
    },
    async (request) => searchListings(db, request.query),
  );

  app.get<{ Querystring: Pick<ListingFilters, 'type' | 'gearKind'> }>(
    '/api/v1/listings/facets',
    {
      schema: {
        operationId: 'listingFacets',
        querystring: {
          type: 'object',
          properties: { type: enumeration(types), gearKind: gearProperties.gearKind },
        },
        response: {
          200: {
            type: 'object',
            required: ['brands'],
            properties: { brands: { type: 'array', items: text } },
          },
        },
      },
    },
    async (request) => {
      const rows = await db.listing.groupBy({
        by: ['brand'],
        where: {
          status: 'published',
          type: request.query.type,
          gearKind: request.query.gearKind,
          brand: { not: null },
        },
        orderBy: { brand: 'asc' },
      });
      return { brands: rows.flatMap(({ brand }) => (brand ? [brand] : [])) };
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/listings/:id',
    {
      schema: {
        operationId: 'getListing',
        params: { type: 'object', required: ['id'], properties: { id: term } },
        response: {
          200: {
            ...listingSchema,
            $id: undefined,
            properties: {
              ...listingSchema.properties,
              sellerId: text,
              viberChatUrl: text,
              telegramChatUrl: text,
              phone: text,
              contactName: text,
              publicEmail: text,
            },
            required: listingSchema.required,
          },
          404: error,
        },
      },
    },
    async (request, reply) => {
      const row = await db.listing.findFirst({
        where: { id: request.params.id, status: 'published' },
        select: {
          ...publicFields,
          ownerId: true,
          externalId: true,
          allowTelegram: true,
          allowViber: true,
          phone: true,
          contactName: true,
          publicEmail: true,
        },
      });
      if (!row)
        return reply
          .code(404)
          .send({ code: 'NOT_FOUND', message: 'Listing not found', requestId: request.id });
      const { ownerId, externalId, contactName, publicEmail, phone, allowTelegram, allowViber, ...publicRow } =
        row;
      const native = !!ownerId && !publicRow.source;
      const importedViber = publicRow.source === 'viber' && externalId;
      const importedTelegram = publicRow.source === 'telegram' && externalId;
      return {
        ...publicListingDto(publicRow),
        ...(phone && { phone }),
        viberChatUrl: importedViber || (native && allowViber) ? viberChatUrl(phone) : undefined,
        telegramChatUrl: importedTelegram
          ? telegramChatUrl(phone, contactName, publicRow.description)
          : native && allowTelegram ? telegramChatUrl(phone) : undefined,
        ...(contactName && { contactName }),
        ...(publicEmail && { publicEmail }),
        ...(!publicRow.source && ownerId && { sellerId: ownerId }),
      };
    },
  );

  app.get(
    '/api/v1/parts',
    {
      schema: {
        operationId: 'listParts',
        response: {
          200: {
            type: 'object',
            required: ['items', 'nextCursor'],
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['id', 'name', 'description'],
                  properties: { id: text, name: text, description: text },
                },
              },
              nextCursor: nullableCursor,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const lang = contentLanguage(request, reply);
      const rows = await db.bikePart.findMany({
        orderBy: { id: 'asc' },
      });
      return {
        items: rows.map((row) => ({
          id: row.id,
          name: translated(lang, row.name, row.nameUk),
          description: translated(lang, row.description, row.descriptionUk),
        })),
        nextCursor: null,
      };
    },
  );
}
