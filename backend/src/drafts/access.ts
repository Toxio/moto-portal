import type { ListingDraft, Prisma } from '@prisma/client';

export class DraftError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly fields?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

export async function lockOwnedDraft(tx: Prisma.TransactionClient, id: string, ownerId: string) {
  // All message, photo and publish operations take this same lock before checking the version.
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "listing_drafts" WHERE id = ${id} AND "ownerId" = ${ownerId} FOR UPDATE
  `;
  if (!row) throw new DraftError(404, 'NOT_FOUND', 'Черновик не найден.');
  return tx.listingDraft.findUniqueOrThrow({ where: { id: row.id } });
}

export function requireActiveVersion(
  draft: Pick<ListingDraft, 'status' | 'version'>,
  version: number,
) {
  if (draft.status !== 'active') throw new DraftError(409, 'DRAFT_CLOSED', 'Черновик закрыт.');
  if (draft.version !== version)
    throw new DraftError(409, 'STALE_DRAFT', 'Черновик изменился. Загрузите последнюю версию.');
}
