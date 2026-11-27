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
  app.get('/api/v1/motorcycle-brands', { schema: { response: { 200: list(text) } } }, async () => ({
    items: (await db.motorcycleBrand.findMany({ orderBy: { name: 'asc' } })).map((b) => b.name),
  }));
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
      async () => ({
        items: await db.motorcycleType.findMany({
          select: { id: true, label: true, imageUrl: withImages },
          orderBy: { label: 'asc' },
        }),
      }),
    );
  }
}
