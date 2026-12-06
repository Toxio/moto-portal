import { createHash } from 'node:crypto';
import { contentLanguage, translated } from './language.js';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
export const motorcycleSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    deal: { type: 'string', enum: ['Продажа', 'Обмен'] },
    transmission: { type: 'string', enum: ['Механика', 'Автомат'] },
    customs: { type: 'string', enum: ['Да', 'Нет'] },
    drive: { type: 'string', enum: ['Кардан', 'Ремень', 'Цепь'] },
    terms: {
      type: 'array',
      uniqueItems: true,
      maxItems: 7,
      items: {
        type: 'string',
        enum: [
          'Обычная продажа',
          'Trade-in',
          'Кредит',
          'Возможна аренда',
          'Лизинг',
          'Возможен обмен',
          'Рассрочка',
        ],
      },
    },
    technical: {
      type: 'array',
      uniqueItems: true,
      maxItems: 9,
      items: {
        type: 'string',
        enum: [
          'На ходу',
          'Сервисная книжка',
          'Без аварий',
          'Требует ремонта',
          'Заводская краска',
          'После ДТП',
          'Гаражное хранение',
          'Не на ходу',
          'Первый владелец',
        ],
      },
    },
    safety: {
      type: 'array',
      uniqueItems: true,
      maxItems: 3,
      items: { type: 'string', enum: ['ABS', 'Крашпеды', 'Ветровое стекло'] },
    },
    comfort: {
      type: 'array',
      uniqueItems: true,
      maxItems: 4,
      items: {
        type: 'string',
        enum: ['Бортовой компьютер', 'Подогрев руля', 'Запуск кнопкой', 'GPS-навигация'],
      },
    },
    engine: { type: 'integer', minimum: 1, maximum: 20000 },
    negotiable: { type: 'boolean' },
    contact: { type: 'string', maxLength: 100 },
    phone: { type: 'string', maxLength: 32 },
    email: { type: 'string', format: 'email', maxLength: 254 },
  },
} as const;
export function registerMotorcycleCatalog(app: FastifyInstance, db: PrismaClient) {
  const text = { type: 'string' } as const;
  const list = (items: object) => ({
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array', items } },
  });
  app.get(
    '/api/v1/motorcycle-brands',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            required: ['items', 'options'],
            properties: {
              items: { type: 'array', items: text },
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['value', 'label'],
                  properties: { value: text, label: text },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const lang = contentLanguage(request, reply);
      const brands = await db.motorcycleBrand.findMany({ orderBy: { name: 'asc' } });
      return {
        items: brands.map((b) => b.name),
        options: brands.map((b) => ({ value: b.name, label: translated(lang, b.name, b.nameUk) })),
      };
    },
  );
  app.get<{ Params: { id: string }; Querystring: { v?: string } }>(
    '/api/v1/category-photos/:id',
    {
      schema: {
        operationId: 'getCategoryPhoto',
        params: { type: 'object', required: ['id'], properties: { id: text } },
        response: { 404: { $ref: 'ApiError#' } },
      },
      config: {
        swaggerTransform: ({ schema, url }) => ({
          schema: {
            ...schema,
            response: {
              200: { content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } } },
              404: { $ref: 'ApiError#' },
            },
          },
          url,
        }),
      },
    },
    async (request, reply) => {
      const photo = await db.categoryPhoto.findUnique({
        where: { id: request.params.id },
        select: { image: true },
      });
      if (!photo)
        return reply.code(404).send({
          code: 'NOT_FOUND',
          message: 'Category photo not found',
          requestId: request.id,
        });
      const image = Buffer.from(photo.image);
      const version = request.query.v;
      const matchesContent =
        typeof version === 'string' &&
        /^[0-9a-f]{12}$/.test(version) &&
        createHash('sha256').update(image).digest('hex').startsWith(version);
      return reply
        .header(
          'cache-control',
          matchesContent ? 'public, max-age=31536000, immutable' : 'public, max-age=2592000',
        )
        .type('image/webp')
        .send(image);
    },
  );
  for (const withImages of [false, true]) {
    const properties = withImages
      ? { id: text, label: text, imageUrl: text }
      : { id: text, label: text };
    app.get(
      '/api/v1/motorcycle-types' + (withImages ? '/with-images' : ''),
      {
        schema: {
          response: {
            200: list({ type: 'object', properties, required: Object.keys(properties) }),
          },
        },
      },
      async (request, reply) => {
        const lang = contentLanguage(request, reply);
        const rows = await db.motorcycleType.findMany({
          select: { id: true, label: true, labelUk: true, imageUrl: withImages },
          orderBy: { label: 'asc' },
        });
        return {
          items: rows.map((row) => ({ ...row, label: translated(lang, row.label, row.labelUk) })),
        };
      },
    );
  }
}
