import { contentLanguage, translated } from './language.js';
import { eventPhotoUrl, photoCutoff } from './event-photos.js';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';

const text = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength, pattern: '\\S' });
const url = { type: 'string', maxLength: 2048, pattern: '^https://[^\\s]+$' };
const date = { type: 'string', format: 'date-time' };
const bad = (message: string) => new DraftError(400, 'INVALID_INPUT', message);
const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});
const eventFields = {
  id: true,
  title: true,
  description: true,
  date: true,
  endDate: true,
  timezone: true,
  city: true,
  location: true,
  imageUrl: true,
  sourceUrl: true,
  gallery: true,
} as const;

const string = { type: 'string' },
  integer = { type: 'integer' };
const dto = (properties: Record<string, unknown>) => object(properties, Object.keys(properties));
const items = (row: unknown) => dto({ items: { type: 'array', items: row } });
const eventDto = dto({
  id: string,
  title: string,
  date,
  endDate: date,
  timezone: string,
  description: string,
  city: string,
  location: string,
  imageUrl: string,
  sourceUrl: string,
  gallery: { type: 'array', items: string },
});
const modelDto = dto({
  id: string,
  brand: string,
  model: string,
  year: integer,
  engineVolume: integer,
  power: integer,
  country: string,
  description: string,
  type: string,
  imageUrl: string,
});
const videoDto = dto({
  id: string,
  title: string,
  channel: string,
  description: string,
  youtubeId: string,
});
interface EventInput {
  title: string;
  description: string;
  date: string;
  endDate: string;
  timezone: string;
  city: string;
  location: string;
  imageUrl?: string;
  submissionId?: string;
  photoIds?: string[];
  sourceUrl?: string;
  gallery?: string[];
}

function modelContent(lang: 'uk' | 'ru', row: import('@prisma/client').JournalModel) {
  return {
    ...row,
    country: translated(lang, row.country, row.countryUk),
    description: translated(lang, row.description, row.descriptionUk),
  };
}
export function registerPortal(app: FastifyInstance, db: PrismaClient) {
  app.get<{ Querystring: { period?: string; limit?: number } }>(
    '/api/v1/events',
    {
      schema: {
        response: { 200: items(eventDto) },
        querystring: object({
          period: { enum: ['upcoming', 'past'] },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
        }),
      },
    },
    async ({ query }) => {
      const past = query.period === 'past',
        now = new Date();
      return {
        items: await db.portalEvent.findMany({
          where: { state: 'approved', endDate: past ? { lte: now } : { gt: now } },
          select: eventFields,
          orderBy: [{ date: past ? 'desc' : 'asc' }, { id: 'asc' }],
          take: query.limit,
        }),
      };
    },
  );
  app.get<{ Params: { id: string } }>(
    '/api/v1/events/:id',
    { schema: { response: { 200: eventDto } } },
    async ({ params }) => {
      const event = await db.portalEvent.findFirst({
        where: { id: params.id, state: 'approved' },
        select: eventFields,
      });
      if (!event) throw new DraftError(404, 'NOT_FOUND', 'Событие не найдено.');
      return event;
    },
  );
  app.post<{ Body: EventInput }>(
    '/api/v1/event-submissions',
    {
      schema: {
        response: { 201: dto({ id: string, state: string }) },
        body: object(
          {
            title: text(160),
            description: text(4000),
            date,
            endDate: date,
            timezone: text(80),
            city: text(100),
            location: text(200),
            imageUrl: url,
            sourceUrl: url,
            submissionId: { type: 'string', format: 'uuid' },
            photoIds: {
              type: 'array',
              maxItems: 13,
              uniqueItems: true,
              items: { type: 'string', format: 'uuid' },
            },
            gallery: { type: 'array', maxItems: 12, items: url },
          },
          ['title', 'description', 'date', 'endDate', 'timezone', 'city', 'location'],
        ),
      },
    },
    async (request, reply) => {
      const { userId } = await requireSession(db, request);
      const body = request.body;
      if (Date.parse(body.endDate) <= Date.parse(body.date))
        throw bad('Окончание должно быть позже начала.');
      try {
        new Intl.DateTimeFormat('ru', { timeZone: body.timezone });
      } catch {
        throw bad('Неизвестный часовой пояс.');
      }
      const { photoIds = [], submissionId, ...fields } = body;
      const urls = photoIds.map(eventPhotoUrl);
      const imageUrl = fields.imageUrl ?? urls.shift() ?? '';
      const gallery = [...urls, ...(fields.gallery ?? [])];
      if (gallery.length > 12) throw bad('Можно прикрепить обложку и до 12 фотографий галереи.');
      const event = await db.$transaction(async (tx) => {
        const select = { id: true, state: true } as const;
        if (submissionId) {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7409,hashtext(${submissionId}))`;
          const existing = await tx.portalEvent.findUnique({
            where: { id: submissionId },
            select: { ...select, authorId: true },
          });
          if (existing) {
            if (existing.authorId !== userId) throw bad('Недопустимый номер заявки.');
            return { id: existing.id, state: existing.state };
          }
        }
        const row = await tx.portalEvent.create({
          data: {
            ...fields,
            id: submissionId,
            title: body.title.trim(),
            authorId: userId,
            imageUrl,
            gallery,
          },
          select,
        });
        if (photoIds.length) {
          const linked = await tx.eventPhoto.updateMany({
            where: {
              id: { in: photoIds },
              ready: true,
              eventId: null,
              placeId: null,
              ownerId: userId,
              createdAt: { gte: photoCutoff() },
            },
            data: { eventId: row.id },
          });
          if (linked.count !== photoIds.length)
            throw bad('Повторно выберите фотографии и отправьте заявку.');
        }
        return row;
      });
      return reply.code(201).send(event);
    },
  );
  app.get(
    '/api/v1/me/event-submissions',
    {
      schema: {
        response: { 200: items(dto({ id: string, title: string, state: string, reason: string })) },
      },
    },
    async (request) => {
      const { userId } = await requireSession(db, request);
      return {
        items: await db.portalEvent.findMany({
          where: { authorId: userId },
          orderBy: { createdAt: 'desc' },
          select: { id: true, title: true, state: true, reason: true },
        }),
      };
    },
  );
  app.get<{ Querystring: { brand?: string; type?: string; minVolume?: number } }>(
    '/api/v1/journal/models',
    {
      schema: {
        response: { 200: items(modelDto) },
        querystring: object({
          brand: text(120),
          type: text(60),
          minVolume: { type: 'integer', minimum: 0 },
        }),
      },
    },
    async (request, reply) => {
      const { query } = request,
        lang = contentLanguage(request, reply);
      const rows = await db.journalModel.findMany({
        where: { brand: query.brand, type: query.type, engineVolume: { gte: query.minVolume } },
        orderBy: [{ brand: 'asc' }, { model: 'asc' }, { year: 'desc' }],
      });
      return { items: rows.map((row) => modelContent(lang, row)) };
    },
  );
  app.get<{ Params: { id: string } }>(
    '/api/v1/journal/models/:id',
    { schema: { response: { 200: modelDto } } },
    async (request, reply) => {
      const { params } = request;
      const model = await db.journalModel.findUnique({ where: { id: params.id } });
      if (!model) throw new DraftError(404, 'NOT_FOUND', 'Модель не найдена.');
      return modelContent(contentLanguage(request, reply), model);
    },
  );
  app.get(
    '/api/v1/journal/videos',
    { schema: { response: { 200: items(videoDto) } } },
    async (request, reply) => {
      const lang = contentLanguage(request, reply);
      const rows = await db.journalVideo.findMany({ orderBy: { title: 'asc' } });
      return {
        items: rows.map((row) => ({
          ...row,
          title: translated(lang, row.title, row.titleUk),
          description: translated(lang, row.description, row.descriptionUk),
        })),
      };
    },
  );
  app.get(
    '/api/v1/me/favorites/models',
    { schema: { response: { 200: items(string) } } },
    async (request) => {
      const { userId } = await requireSession(db, request);
      return {
        items: (
          await db.modelFavorite.findMany({ where: { userId }, select: { modelId: true } })
        ).map((x) => x.modelId),
      };
    },
  );
  app.put<{ Params: { id: string } }>('/api/v1/me/favorites/models/:id', async (request, reply) => {
    const { userId } = await requireSession(db, request),
      modelId = request.params.id;
    if (!(await db.journalModel.findUnique({ where: { id: modelId }, select: { id: true } })))
      throw new DraftError(404, 'NOT_FOUND', 'Модель не найдена.');
    await db.modelFavorite.createMany({ data: [{ userId, modelId }], skipDuplicates: true });
    return reply.code(204).send();
  });
  app.delete<{ Params: { id: string } }>(
    '/api/v1/me/favorites/models/:id',
    async (request, reply) => {
      const { userId } = await requireSession(db, request);
      await db.modelFavorite.deleteMany({ where: { userId, modelId: request.params.id } });
      return reply.code(204).send();
    },
  );
}
