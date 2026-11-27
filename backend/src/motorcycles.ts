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
const types = [
  { id: 'sport', label: 'Спортбайки', imageUrl: '/categories/sport.jpg' },
  {
    id: 'chopper',
    label: 'Чопперы',
    imageUrl:
      'https://japanlife-moto.ru/upload/resize_cache/webp/iblock/234/qnaqmqp8grerh62zg2b70nu0y4129tzd.webp',
  },
  {
    id: 'touring',
    label: 'Туристы',
    imageUrl:
      'https://static.wixstatic.com/media/720c00_8cb6740020244a23b94f5c9505f0b3b5~mv2.jpg/v1/fill/w_1103,h_675,al_c,q_85,enc_avif,quality_auto/720c00_8cb6740020244a23b94f5c9505f0b3b5~mv2.jpg',
  },
  {
    id: 'cruiser',
    label: 'Круизеры',
    imageUrl: 'https://images.unsplash.com/photo-1558981000-f294a6ed32b2?w=320&q=80',
  },
  {
    id: 'enduro',
    label: 'Эндуро / Кросс',
    imageUrl: 'https://hyperlook.ru/upload/iblock/5db/lrxbhf9y6vc50olhl9memi4npzi31bvp.jpg',
  },
  {
    id: 'retro',
    label: 'Ретро',
    imageUrl: 'https://carakoom.com/data/wall/787/640b66f9_medium.jpg',
  },
] as const;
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
        items: types.map(({ id, label, imageUrl }) =>
          withImages ? { id, label, imageUrl } : { id, label },
        ),
      }),
    );
  }
}
