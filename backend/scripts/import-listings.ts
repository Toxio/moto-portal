import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { editable, prepareListing } from '../src/admin/edit.js';
import { databaseUrl } from '../src/config.js';
import { connectDatabase } from '../src/database.js';
import { mediaStorageBudget, storedMediaBytes } from '../src/media-budget.js';
import { IMAGE_LIMIT, preparePhoto } from '../src/media-images.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { source: { type: 'string', default: 'viber' } },
});
if (positionals.length !== 1 || !values.source)
  throw new Error('Укажите JSON-файл публикаций и при необходимости --source ID.');
const source = values.source;
const manifest = resolve(positionals[0]);
const posts: unknown = JSON.parse(await readFile(manifest, 'utf8'));
if (!Array.isArray(posts) || !posts.length) throw new Error('Нужен непустой массив публикаций.');
const allowed = new Set([
  ...editable.Listing.filter((k) => !['source', 'isPremium', 'status'].includes(k)),
  'externalId',
  'publishedAt',
  'photoFiles',
  'sourceGroup',
  'sellerPhone',
  'negotiable',
]);
const mime = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);
async function loadPhotos(files: unknown) {
  if (!Array.isArray(files) || !files.length || files.length > 8)
    throw new Error('Укажите от одной до восьми фотографий.');
  const photos = [];
  for (const file of files) {
    if (typeof file !== 'string') throw new Error('Ожидается путь к фотографии.');
    const path = resolve(dirname(manifest), file);
    if ((await stat(path)).size > IMAGE_LIMIT) throw new Error('Слишком большая фотография.');
    const { main, thumbnail } = await preparePhoto(
      await readFile(path),
      mime.get(extname(path).toLowerCase()) ?? '',
    );
    photos.push({ id: randomUUID(), image: main, thumbnail });
  }
  return photos;
}
function motorcycleKey(group: unknown, phone: unknown, fields: Record<string, unknown>) {
  if (
    typeof group !== 'string' ||
    !group.trim() ||
    typeof phone !== 'string' ||
    fields.type !== 'motorcycle' ||
    typeof fields.brand !== 'string' ||
    !fields.brand.trim() ||
    typeof fields.model !== 'string' ||
    !fields.model.trim() ||
    !Number.isInteger(fields.year) ||
    typeof fields.mileageKm !== 'number' ||
    fields.mileageKm <= 0
  )
    return undefined;
  let digits = phone.replace(/[^0-9]/g, '');
  if (/^0[0-9]{9}$/.test(digits)) digits = '38' + digits;
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return undefined;
  const normalized = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');
  const key = [
    normalized(group),
    digits,
    normalized(fields.brand),
    normalized(fields.model),
    fields.year,
    fields.mileageKm,
  ];
  return 'moto-v1/' + createHash('sha256').update(JSON.stringify(key)).digest('hex');
}
const entries = [];
for (const [index, post] of posts.entries()) {
  if (!post || typeof post !== 'object' || Object.keys(post).some((key) => !allowed.has(key)))
    throw new Error('Неизвестные поля в записи ' + (index + 1));
  const {
    externalId: postId,
    publishedAt,
    photoFiles,
    sourceGroup,
    sellerPhone,
    negotiable,
    ...fields
  } = post;
  if (negotiable !== undefined && (typeof negotiable !== 'boolean' || fields.type !== 'motorcycle'))
    throw new Error(
      'Поле negotiable ожидает логическое значение для мотоцикла, запись ' + (index + 1),
    );
  if (fields.phone === undefined && sellerPhone) fields.phone = sellerPhone;
  const externalId = postId ?? motorcycleKey(sourceGroup, sellerPhone, fields);
  if (typeof externalId !== 'string' || !externalId.trim() || externalId.length > 512)
    throw new Error('Укажите стабильный externalId для записи ' + (index + 1));
  const date = new Date(publishedAt);
  if (
    typeof publishedAt !== 'string' ||
    !/(Z|[+-]\d\d:\d\d)$/i.test(publishedAt) ||
    !Number.isFinite(date.getTime())
  )
    throw new Error('Укажите дату публикации с часовым поясом для записи ' + (index + 1));
  if (!fields.currency || !fields.condition)
    throw new Error('Укажите валюту и состояние из публикации ' + (index + 1));
  if (photoFiles && fields.imageUrls) throw new Error('Укажите один источник фотографий.');
  const photos = photoFiles ? await loadPhotos(photoFiles) : [];
  if (photos.length) fields.imageUrls = photos.map((p) => '/api/v1/media/' + p.id);
  entries.push({ externalId: externalId.trim(), date, fields, photos, negotiable });
}
const { prisma } = connectDatabase(databaseUrl(process.env.DATABASE_URL));
try {
  const count = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
      let count = 0;
      let addedPhotos = false;
      for (const { externalId, date, fields, photos, negotiable } of entries) {
        const listing = await prepareListing(tx, null, { ...fields, source });
        if (negotiable !== undefined) listing.motorcycle = { negotiable };
        const [created] = await tx.listing.createManyAndReturn({
          data: [{ ...listing, externalId, createdAt: date, publishedAt: date }],
          skipDuplicates: true,
          select: { id: true },
        });
        if (!created) continue;
        if (photos.length) {
          addedPhotos = true;
          await tx.importedListingPhoto.createMany({
            data: photos.map((photo) => ({ ...photo, listingId: created.id })),
          });
        }
        count++;
      }
      if (addedPhotos && (await storedMediaBytes(tx)) > BigInt(mediaStorageBudget()))
        throw new Error('Исчерпан бюджет хранилища.');
      return count;
    },
    { timeout: 60000 },
  );
  console.log('Добавлено: %d. Уже существовало: %d.', count, posts.length - count);
} finally {
  await prisma.$disconnect();
}
