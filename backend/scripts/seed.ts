import { catalogFixtures } from './catalog-fixtures.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';

if (!['development', 'test'].includes(process.env.NODE_ENV ?? '')) {
  throw new Error('Seed requires NODE_ENV=development or NODE_ENV=test');
}
const url = databaseUrl(process.env.DATABASE_URL);
const seedTestListings = process.env.NODE_ENV === 'test';
if (seedTestListings && url !== databaseUrl(process.env.TEST_DATABASE_URL)) {
  throw new Error('Listing fixtures require the dedicated TEST_DATABASE_URL');
}
const { prisma } = connectDatabase(url);
const parts = [
  {
    id: 'seat',
    nameUk: 'Сидіння',
    descriptionUk: 'Сидіння й оббивка',
    name: 'Сиденье',
    description: 'Сиденье и обивка',
  },
  {
    id: 'brakes',
    nameUk: 'Гальма',
    descriptionUk: 'Диски, колодки, супорти, ABS',
    name: 'Тормоза',
    description: 'Диски, колодки, суппорты, ABS',
  },
  {
    id: 'front-wheel',
    nameUk: 'Переднє колесо',
    descriptionUk: 'Передній диск, шина, гальмівний диск',
    name: 'Переднее колесо',
    description: 'Передний диск, шина, тормозной диск',
  },
  {
    id: 'rear-wheel',
    nameUk: 'Заднє колесо',
    descriptionUk: 'Задній диск, шина, гальмівний диск',
    name: 'Заднее колесо',
    description: 'Задний диск, шина, тормозной диск',
  },
  {
    id: 'exhaust',
    nameUk: 'Вихлоп',
    descriptionUk: 'Глушник і колектор',
    name: 'Выхлоп',
    description: 'Глушитель и коллектор',
  },
  {
    id: 'handlebar',
    nameUk: 'Кермо',
    descriptionUk: 'Кермо, гріпси, перемикачі',
    name: 'Руль',
    description: 'Руль, грипсы, переключатели',
  },
];
try {
  await prisma.$transaction(async (tx) => {
    for (const part of parts) {
      await tx.bikePart.upsert({
        where: { id: part.id },
        create: part,
        update: {},
      });
    }

    if (!seedTestListings) return;
    await tx.user.upsert({
      where: { id: 'demo-seller' },
      create: { id: 'demo-seller', nickname: 'La Moto' },
      update: {},
    });
    const day = 86_400_000;
    for (const [id, title, start, end] of [
      ['demo-upcoming', 'Клубная встреча', 1, 1.2],
      ['demo-ongoing', 'Многодневный мотопробег', -1, 2],
      ['demo-past', 'Фотоотчёт с трек-дня', -3, -2],
    ] as const) {
      const dates = {
        date: new Date(Date.now() + start * day),
        endDate: new Date(Date.now() + end * day),
      };
      const imageUrl = catalogFixtures[0].imageUrl;
      await tx.portalEvent.upsert({
        where: { id },
        update: dates,
        create: {
          id,
          title,
          ...dates,
          authorId: 'demo-seller',
          state: 'approved',
          timezone: 'Europe/Kyiv',
          city: 'Киев',
          location: 'Клуб',
          description: title,
          imageUrl,
          gallery: [imageUrl],
        },
      });
    }
    for (const fixture of catalogFixtures) {
      const data = { ...fixture, ownerId: 'demo-seller', publishedAt: fixture.createdAt };
      // An edited demo listing belongs to its users even if the seed runs again.
      const updated = await tx.listing.updateMany({
        where: { id: fixture.id, revision: 0 },
        data,
      });
      if (!updated.count) await tx.listing.createMany({ data: [data], skipDuplicates: true });
    }
  });
} finally {
  await prisma.$disconnect();
}
