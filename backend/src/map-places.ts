import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { contentLanguage } from './language.js';
import { mapRegions } from './auth/profile.js';
import { requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';

const text = { type: 'string' };
const region = { type: 'string', enum: mapRegions };
const lng = { type: 'number', minimum: -180, maximum: 180 };
const lat = { type: 'number', minimum: -85, maximum: 85 };
const fields = {
  kind: { type: 'string', minLength: 1, maxLength: 120 },
  title: { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' },
  address: { type: 'string', minLength: 1, maxLength: 240, pattern: '\\S' },
  description: { type: 'string', maxLength: 1200 },
  region,
  lat,
  lng,
};
const publicFields = {
  id: text,
  kindLabel: text,
  icon: text,
  ...fields,
  paymentConfirmed: { type: 'boolean' },
};
const ownFields = {
  id: text,
  title: text,
  state: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
  reason: text,
};
const list = (properties: Record<string, object>) => ({
  type: 'array',
  items: { type: 'object', properties, required: Object.keys(properties) },
});
const error = { $ref: 'ApiError#' };
type Submission = {
  requestKey: string;
  title: string;
  kind: string;
  address: string;
  region: string;
  description?: string;
  contactEmail: string;
  lat: number;
  lng: number;
};
const own = '/api/v1/me/map-places';

export function registerMapPlaces(app: FastifyInstance, db: PrismaClient) {
  app.get(
    '/api/v1/map/place-types',
    {
      schema: {
        operationId: 'listMapPlaceTypes',
        response: {
          200: {
            type: 'object',
            required: ['items'],
            properties: { items: list({ value: text, label: text, icon: text }) },
          },
        },
      },
    },
    async (req, reply) => {
      const lang = contentLanguage(req, reply);
      const rows = await db.mapPlaceType.findMany({
        orderBy: lang === 'uk' ? { nameUk: 'asc' } : { name: 'asc' },
      });
      return {
        items: rows.map((r) => ({
          value: r.id,
          label: lang === 'uk' ? r.nameUk : r.name,
          icon: r.icon,
        })),
      };
    },
  );
  app.get<{
    Querystring: {
      west: number;
      east: number;
      south: number;
      north: number;
      kind?: string;
      region?: string;
    };
  }>(
    '/api/v1/map/places',
    {
      schema: {
        operationId: 'listMapPlaces',
        querystring: {
          type: 'object',
          required: ['west', 'east', 'south', 'north'],
          properties: {
            west: lng,
            east: lng,
            south: { type: 'number', minimum: -90, maximum: 90 },
            north: { type: 'number', minimum: -90, maximum: 90 },
            region,
            kind: fields.kind,
          },
        },
        response: {
          200: {
            type: 'object',
            required: ['items', 'hasMore'],
            properties: { items: list(publicFields), hasMore: { type: 'boolean' } },
          },
          400: error,
        },
      },
    },
    async (req, reply) => {
      const lang = contentLanguage(req, reply);
      const { west, east, south, north, region, kind } = req.query;
      if (west > east || south > north)
        throw new DraftError(400, 'INVALID_BOUNDS', 'Некорректная область карты.');
      const rows = await db.mapPlace.findMany({
        where: {
          state: 'approved',
          region,
          kind,
          lat: { gte: south, lte: north },
          lng: { gte: west, lte: east },
        },
        select: {
          id: true,
          title: true,
          kind: true,
          placeType: { select: { name: true, nameUk: true, icon: true } },
          address: true,
          description: true,
          region: true,
          lat: true,
          lng: true,
          paymentConfirmed: true,
        },
        orderBy: { id: 'asc' },
        take: 301,
      });
      return {
        items: rows
          .slice(0, 300)
          .map(({ placeType, ...place }) => ({
            ...place,
            icon: placeType.icon,
            kindLabel: lang === 'uk' ? placeType.nameUk : placeType.name,
          })),
        hasMore: rows.length > 300,
      };
    },
  );
  app.get(
    own,
    {
      schema: {
        operationId: 'myMapPlaces',
        response: {
          200: { type: 'object', required: ['items'], properties: { items: list(ownFields) } },
          401: error,
        },
      },
    },
    async (req, reply) => {
      const { userId } = await requireSession(db, req);
      reply.header('Cache-Control', 'private, no-store');
      return {
        items: await db.mapPlace.findMany({
          where: { authorId: userId },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: { id: true, title: true, state: true, reason: true },
        }),
      };
    },
  );
  app.post<{ Body: Submission }>(
    own,
    {
      schema: {
        operationId: 'submitMapPlace',
        body: {
          type: 'object',
          additionalProperties: false,
          required: [
            'requestKey',
            'title',
            'kind',
            'address',
            'region',
            'lat',
            'lng',
            'contactEmail',
          ],
          properties: {
            ...fields,
            requestKey: { type: 'string', format: 'uuid' },
            contactEmail: { type: 'string', format: 'email', maxLength: 254 },
          },
        },
        response: {
          201: { type: 'object', required: ['id'], properties: { id: text } },
          400: error,
          401: error,
          403: error,
        },
      },
    },
    async (req, reply) => {
      const { userId } = await requireSession(db, req);
      const { requestKey, kind, region, title, address, description, contactEmail, lat, lng } =
        req.body;
      const row = await db.$transaction(async (tx) => {
        const type = await tx.mapPlaceType.findUnique({
          where: { id: kind },
          select: { id: true },
        });
        if (!type)
          throw new DraftError(400, 'INVALID_PLACE_TYPE', 'Выберите тип места из справочника.');
        await tx.mapPlace.createMany({
          data: {
            authorId: userId,
            requestKey,
            kind,
            region,
            title: title.trim(),
            address: address.trim(),
            description: description?.trim(),
            contactEmail,
            lat,
            lng,
          },
          skipDuplicates: true,
        });
        return tx.mapPlace.findUniqueOrThrow({
          where: { authorId_requestKey: { authorId: userId, requestKey } },
          select: { id: true },
        });
      });
      return reply.code(201).send(row);
    },
  );
}
