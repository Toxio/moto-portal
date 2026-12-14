import type { Prisma, PrismaClient } from '@prisma/client';
import { DraftError } from './drafts/access.js';

export function mediaStorageBudget(value = process.env.MEDIA_STORAGE_BUDGET_BYTES) {
  const bytes = Number(value ?? 5 * 1024 ** 3);
  if (!Number.isSafeInteger(bytes) || bytes < 1)
    throw new Error('MEDIA_STORAGE_BUDGET_BYTES must be a positive integer');
  return bytes;
}

export async function storedMediaBytes(db: Prisma.TransactionClient) {
  // Older releases tracked only the main image. Reserve 512 KiB for its 360px thumbnail.
  const [usage] = await db.$queryRaw<{ used: bigint }[]>`
    SELECT (SELECT COALESCE(SUM(COALESCE("storageBytes", "byteSize" + 524288,
      CASE WHEN status = 'ready' THEN 12582912 ELSE 0 END)), 0)::bigint FROM media) + (SELECT COALESCE(SUM("storageBytes"),0)::bigint FROM "EventPhoto") + (SELECT COALESCE(SUM(octet_length(image)),0)::bigint FROM profile_avatars) + (SELECT COALESCE(SUM(octet_length(image) + octet_length(thumbnail)),0)::bigint FROM imported_listing_photos) + (SELECT COALESCE(SUM(octet_length(image)),0)::bigint FROM category_photos) + (SELECT COALESCE(SUM(octet_length(image) + octet_length(thumbnail)),0)::bigint FROM community_photos) + (SELECT COALESCE(SUM(octet_length(image) + octet_length(thumbnail)),0)::bigint FROM forum_photos) + (SELECT COALESCE(SUM(octet_length(image)),0)::bigint FROM forum_reported_versions) AS used`;
  return usage.used;
}

// Reserve both objects before writing either. Failed writes keep their reservation until retry or cleanup.
export async function reserveStorage(db: PrismaClient, id: string, bytes: number, budget: number) {
  await db.$transaction(async (tx) => {
    // All API replicas share this short reservation lock. Object uploads happen after commit.
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
    const photo = await tx.media.findUnique({
      where: { id },
      select: { status: true, storageBytes: true },
    });
    if (!photo || photo.status === 'removed')
      throw new DraftError(404, 'NOT_FOUND', 'Фотография не найдена.');
    if (photo.status === 'ready' || bytes <= (photo.storageBytes ?? 0)) return;
    const used = await storedMediaBytes(tx);
    if (used + BigInt(bytes - (photo.storageBytes ?? 0)) > BigInt(budget))
      throw new DraftError(
        507,
        'MEDIA_STORAGE_FULL',
        'Хранилище фото заполнено. Повторите загрузку позже.',
      );
    await tx.media.updateMany({
      where: { id, status: 'pending' },
      data: { storageBytes: bytes },
    });
  });
}
