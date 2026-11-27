import sharp from 'sharp';
import { expect, it } from 'vitest';
import { preparePhoto } from '../src/media-images.js';

it('auto-orients a photo, strips metadata and scales both WebP renditions without stretching', async () => {
  const jpeg = await sharp({
    create: { width: 2000, height: 1000, channels: 3, background: 'red' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const photo = await preparePhoto(jpeg, 'image/jpeg');
  expect(photo).toMatchObject({ width: 800, height: 1600, byteSize: photo.main.length });
  const main = await sharp(photo.main).metadata();
  expect(main).toMatchObject({ format: 'webp', width: 800, height: 1600 });
  expect(main.exif).toBeUndefined();
  expect(await sharp(photo.thumbnail).metadata()).toMatchObject({
    format: 'webp',
    width: 180,
    height: 360,
  });
});

it('rejects an allowed image declared with the wrong MIME type', async () => {
  const png = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  await expect(preparePhoto(png, 'image/jpeg')).rejects.toMatchObject({ code: 'INVALID_PHOTO' });
});
