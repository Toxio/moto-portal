import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, MapPresence } from '@prisma/client';
import { avatarUrl, mapRegions } from './auth/profile.js';
import { getSession, requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';

const own = '/api/v1/me/map-presence';
const region = { type: 'string', enum: mapRegions };
const latitude = { type: 'number', minimum: -90, maximum: 90 };
const longitude = { type: 'number', minimum: -180, maximum: 180 };
const text = { type: 'string' };
const details = {
  region,
  bikeType: { type: 'string', maxLength: 80 },
  kmToday: { type: 'integer', minimum: 0, maximum: 3000 },
};
const reasons = ['flat_tire', 'crash', 'engine', 'unwell'] as const;
const sosSchema = {
  type: 'object',
  nullable: true,
  required: ['reason', 'until'],
  properties: {
    reason: { type: 'string', enum: reasons },
    until: { type: 'string', format: 'date-time' },
  },
};
function activeSos(row: MapPresence) {
  return row.sosReason && row.sosUntil && row.sosUntil > new Date()
    ? { reason: row.sosReason, until: row.sosUntil }
    : null;
}
export function visiblePresence(online: boolean) {
  return {
    OR: [
      { sosUntil: { gt: new Date() } },
      { sosOnly: false, seenAt: { gt: visibleSince(online) } },
    ],
  };
}
export function hasVisiblePresence(
  row: Pick<MapPresence, 'sosUntil' | 'sosOnly' | 'seenAt'> | null,
) {
  if (!row) return false;
  return (
    !!(row.sosUntil && row.sosUntil > new Date()) ||
    (!row.sosOnly && row.seenAt > visibleSince(false))
  );
}
function ownerView(row: MapPresence | null) {
  if (!row || !hasVisiblePresence(row)) return { presence: null };
  return {
    presence: {
      region: row.region,
      bikeType: row.bikeType,
      kmToday: kmToday(row),
      sos: activeSos(row),
      sosOnly: row.sosOnly,
    },
  };
}
const ownerState = {
  type: 'object',
  nullable: true,
  required: [...Object.keys(details), 'sos', 'sosOnly'],
  properties: { ...details, sos: sosSchema, sosOnly: { type: 'boolean' } },
};
const ownerReply = { type: 'object', required: ['presence'], properties: { presence: ownerState } };
const marker = {
  sos: sosSchema,
  id: text,
  nickname: text,
  bikeIcon: text,
  avatarUrl: { type: 'string', nullable: true },
  city: text,
  ...details,
  lat: latitude,
  lng: longitude,
  allowMapMessages: { type: 'boolean' },
  isOnline: { type: 'boolean' },
};
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const kmToday = (row: MapPresence) => (row.kmDay === day.format(new Date()) ? row.km : 0);
const rounded = (n: number) => Math.round(n * 100) / 100;
export const visibleSince = (online: boolean) =>
  new Date(Date.now() - (online ? 2 * 60 : 24 * 3600) * 1000);
type Position = { lat: number; lng: number };
type Details = { region: string; bikeType: string; kmToday: number };
type Query = {
  riderId?: string;
  region?: string;
  mode?: 'online' | 'all';
  west?: number;
  east?: number;
  south?: number;
  north?: number;
};
const version = { type: 'string', format: 'uuid' };
const error = { $ref: 'ApiError#' };
const errors = { 400: error, 401: error, 403: error };

export function registerMap(app: FastifyInstance, db: PrismaClient) {
  app.get<{ Querystring: Query }>(
    '/api/v1/map/bikers',
    {
      schema: {
        operationId: 'listMapBikers',
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            region,
            riderId: { type: 'string', minLength: 1, maxLength: 200 },
            mode: { type: 'string', enum: ['online', 'all'] },
            west: longitude,
            east: longitude,
            south: latitude,
            north: latitude,
          },
        },
        response: {
          200: {
            type: 'object',
            required: ['items', 'hasMore'],
            properties: {
              items: {
                type: 'array',
                items: { type: 'object', required: Object.keys(marker), properties: marker },
              },
              hasMore: { type: 'boolean' },
            },
          },
          400: error,
        },
      },
    },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const { west, east, south, north, region, mode = 'online' } = req.query;
      const bounds = [west, east, south, north].filter((v) => v !== undefined);
      if (bounds.length && (bounds.length !== 4 || south! > north! || west! > east!))
        throw new DraftError(400, 'INVALID_BOUNDS', 'Некорректная область карты.');
      const rows = await db.mapPresence.findMany({
        where: {
          region,
          userId: req.query.riderId,
          ...visiblePresence(mode === 'online'),
          lat: { gte: south, lte: north },
          lng: { gte: west, lte: east },
        },
        include: {
          user: {
            select: {
              nickname: true,
              bikeIcon: true,
              city: true,
              allowMapMessages: true,
              useAvatarOnMap: true,
              avatar: { select: { revision: true } },
            },
          },
        },
        orderBy: [
          { sosUntil: { sort: 'desc', nulls: 'last' } },
          { seenAt: 'desc' },
          { userId: 'asc' },
        ],
        take: 301,
      });
      const page = rows.slice(0, 300);
      const closed = page.filter((r) => !r.user.allowMapMessages).map((r) => r.userId);
      const viewer = closed.length ? await getSession(db, req) : null;
      const chats = viewer
        ? await db.listingChat.findMany({
            where: {
              listingId: null,
              messageCount: { gt: 0 },
              OR: [
                { buyerId: viewer.userId, sellerId: { in: closed } },
                { sellerId: viewer.userId, buyerId: { in: closed } },
              ],
            },
            select: { buyerId: true, sellerId: true },
          })
        : [];
      const contacts = new Set(
        chats.map((c) => (c.buyerId === viewer?.userId ? c.sellerId : c.buyerId)),
      );
      const cutoff = visibleSince(true);
      return {
        items: page.map((r) => ({
          sos: activeSos(r),
          id: r.userId,
          nickname: r.user.nickname,
          bikeIcon: r.user.bikeIcon,
          city: r.user.city,
          avatarUrl:
            r.user.useAvatarOnMap && r.user.avatar ? avatarUrl(r.user.avatar.revision) : null,
          region: r.region,
          bikeType: r.bikeType,
          lat: r.lat,
          lng: r.lng,
          kmToday: kmToday(r),
          allowMapMessages: r.user.allowMapMessages || contacts.has(r.userId),
          isOnline: r.seenAt > cutoff,
        })),
        hasMore: rows.length > 300,
      };
    },
  );
  app.get(
    own,
    { schema: { operationId: 'getMapPresence', response: { 200: ownerReply, ...errors } } },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const r = await db.mapPresence.findUnique({ where: { userId } });
      return ownerView(r);
    },
  );
  app.post<{ Body: Position & Details & { consent: true } }>(
    own,
    {
      schema: {
        operationId: 'shareMapPresence',
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['consent', 'lat', 'lng', ...Object.keys(details)],
          properties: {
            consent: { type: 'boolean', enum: [true] },
            lat: latitude,
            lng: longitude,
            ...details,
          },
        },
        response: {
          200: { type: 'object', required: ['version'], properties: { version } },
          ...errors,
        },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const { lat, lng, region, bikeType, kmToday } = req.body;
      const data = {
        lat: rounded(lat),
        lng: rounded(lng),
        region,
        bikeType: bikeType.trim(),
        km: kmToday,
        kmDay: day.format(new Date()),
        seenAt: new Date(),
        version: randomUUID(),
      };
      return db.mapPresence.upsert({
        where: { userId },
        create: { userId, ...data },
        update: { ...data, sosOnly: false },
        select: { version: true },
      });
    },
  );
  app.put<{
    Body: Position & {
      region: string;
      bikeType: string;
      reason: (typeof reasons)[number];
      consent: true;
    };
  }>(
    own + '/sos',
    {
      schema: {
        operationId: 'publishMapSos',
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['lat', 'lng', 'region', 'bikeType', 'reason', 'consent'],
          properties: {
            lat: latitude,
            lng: longitude,
            region,
            bikeType: details.bikeType,
            reason: { type: 'string', enum: reasons },
            consent: { type: 'boolean', enum: [true] },
          },
        },
        response: { 200: ownerReply, ...errors },
      },
    },
    async (req) => {
      const { userId } = await requireSession(db, req);
      const { lat, lng, region, bikeType, reason } = req.body;
      const now = new Date();
      const until = new Date(now.getTime() + 2 * 60 * 60_000);
      // One upsert preserves an active ordinary presence, even across simultaneous publications.
      const [row] = await db.$queryRaw<MapPresence[]>`
        INSERT INTO map_presence ("userId", version, region, lat, lng, "bikeType", km, "kmDay", "seenAt", "sosReason", "sosUntil", "sosOnly")
        VALUES (${userId}, ${randomUUID()}::uuid, ${region}, ${rounded(lat)}, ${rounded(lng)}, ${bikeType.trim()}, 0, ${day.format(now)}, ${now}, ${reason}, ${until}, true)
        ON CONFLICT ("userId") DO UPDATE SET
          lat = EXCLUDED.lat, lng = EXCLUDED.lng, region = EXCLUDED.region, "seenAt" = EXCLUDED."seenAt",
          "sosReason" = EXCLUDED."sosReason", "sosUntil" = EXCLUDED."sosUntil",
          "sosOnly" = map_presence."sosOnly" OR map_presence."seenAt" <= ${visibleSince(false)}
        RETURNING *`;
      return ownerView(row);
    },
  );
  app.delete(
    own + '/sos',
    { schema: { operationId: 'cancelMapSos', response: { 200: ownerReply, ...errors } } },
    async (req) => {
      const { userId } = await requireSession(db, req);
      return db.$transaction(async (tx) => {
        await tx.mapPresence.deleteMany({ where: { userId, sosOnly: true } });
        await tx.mapPresence.updateMany({
          where: { userId, sosOnly: false },
          data: { sosReason: null, sosUntil: null },
        });
        return ownerView(await tx.mapPresence.findUnique({ where: { userId } }));
      });
    },
  );
  app.patch<{ Body: Position & { version: string } }>(
    own,
    {
      schema: {
        operationId: 'refreshMapPresence',
        body: {
          type: 'object',
          required: ['lat', 'lng', 'version'],
          additionalProperties: false,
          properties: { lat: latitude, lng: longitude, version },
        },
        response: { 204: { type: 'null' }, ...errors, 409: error },
      },
    },
    async (req, reply) => {
      const { userId } = await requireSession(db, req);
      const { lat, lng, version } = req.body;
      const changed = await db.mapPresence.updateMany({
        where: { userId, version, sosOnly: false, seenAt: { gt: visibleSince(false) } },
        data: { lat: rounded(lat), lng: rounded(lng), seenAt: new Date() },
      });
      if (!changed.count) throw new DraftError(409, 'MAP_SHARING_ENDED', 'Показ позиции завершён.');
      return reply.code(204).send();
    },
  );
  app.delete(
    own,
    { schema: { operationId: 'hideMapPresence', response: { 204: { type: 'null' }, ...errors } } },
    async (req, reply) => {
      const { userId } = await requireSession(db, req);
      await db.mapPresence.deleteMany({ where: { userId } });
      return reply.code(204).send();
    },
  );
}
