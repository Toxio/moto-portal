import type { Prisma } from '@prisma/client';
import { DraftError } from './drafts/access.js';
import { eventPhotoUrl, photoCutoff } from './event-photos.js';

export function placeWebsite(raw: string | undefined) {
  const value = raw?.trim();
  if (!value) return '';
  const url = URL.parse(value);
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password
  )
    throw new DraftError(400, 'INVALID_WEBSITE', 'Введите ссылку на сайт с http:// или https://.');
  return url.href;
}

export async function setPlacePhoto(
  tx: Prisma.TransactionClient,
  placeId: string,
  url: string,
  actorId: string,
) {
  const old = await tx.eventPhoto.findUnique({ where: { placeId }, select: { id: true } });
  if (old && eventPhotoUrl(old.id) === url) return;
  if (old) await tx.eventPhoto.update({ where: { id: old.id }, data: { placeId: null } });
  if (!url) return;
  const id = /^\/api\/v1\/event-photos\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(
    url,
  )?.[1];
  if (id) {
    const changed = await tx.eventPhoto.updateMany({
      where: {
        id,
        ownerId: actorId,
        ready: true,
        eventId: null,
        placeId: null,
        createdAt: { gte: photoCutoff() },
      },
      data: { placeId },
    });
    if (changed.count) return;
  }
  throw new DraftError(400, 'INVALID_PLACE_PHOTO', 'Выберите фотографию ещё раз.');
}
