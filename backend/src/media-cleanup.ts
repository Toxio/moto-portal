import type { PrismaClient } from '@prisma/client';
import type { MediaStorage } from './media-storage.js';

// Removal is durable: a failed file deletion leaves a tombstone for the next sweep.
export async function removeStoredPhotos(db: PrismaClient, storage: MediaStorage, ids: string[]) {
  for (const id of ids) {
    await storage.remove(id);
    await db.media.deleteMany({ where: { id, status: 'removed' } });
  }
}

export async function cleanupMedia(db: PrismaClient, storage: MediaStorage, now = new Date()) {
  const hourAgo = new Date(now.valueOf() - 3600_000);
  const monthAgo = new Date(now.valueOf() - 30 * 24 * 3600_000);
  const expired = {
    OR: [
      { status: 'removed' as const },
      { draft: { status: 'cancelled' as const } },
      { draft: { status: 'active' as const, updatedAt: { lt: monthAgo } } },
      { status: 'pending' as const, updatedAt: { lt: hourAgo } },
    ],
  };
  const candidates = await db.media.findMany({
    where: expired,
    select: { id: true, draftId: true },
    orderBy: { updatedAt: 'asc' },
    take: 100,
  });
  for (const { id, draftId } of candidates) {
    const claimed = await db.$transaction(async (tx) => {
      // A concurrent upload, publish or resume may have changed eligibility since the scan.
      await tx.$queryRaw`SELECT id FROM "listing_drafts" WHERE id = ${draftId} FOR UPDATE`;
      const photo = await tx.media.findFirst({
        where: { id, ...expired },
        select: { status: true },
      });
      if (!photo) return false;
      if (photo.status !== 'removed') {
        await tx.media.update({ where: { id }, data: { status: 'removed' } });
        // Preserve the inactivity timestamp so all photos from an abandoned draft expire together.
        await tx.$executeRaw`UPDATE "listing_drafts" SET version = version + 1 WHERE id = ${draftId} AND status = 'active'`;
      }
      return true;
    });
    if (claimed) await removeStoredPhotos(db, storage, [id]);
  }
}
