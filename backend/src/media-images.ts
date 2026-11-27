import sharp from 'sharp';
import { DraftError } from './drafts/access.js';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_LIMIT = 8 * 1024 * 1024;

export async function preparePhoto(input: Buffer, contentType: string) {
  try {
    const image = sharp(input, { limitInputPixels: 32_000_000, failOn: 'warning' });
    const metadata = await image.metadata();
    if (
      !IMAGE_TYPES.includes(contentType) ||
      'image/' + metadata.format !== contentType ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > 12000 ||
      metadata.height > 12000 ||
      (metadata.pages ?? 1) !== 1
    )
      throw new Error('Unsupported photo');
    const { data: main, info } = await image
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumbnail = await sharp(main)
      .resize({
        width: 360,
        height: 360,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 74 })
      .toBuffer();
    return { main, thumbnail, width: info.width, height: info.height, byteSize: main.byteLength };
  } catch {
    throw new DraftError(
      400,
      'INVALID_PHOTO',
      'Выберите обычную фотографию JPEG, PNG или WebP до 32 мегапикселей и 12 000 пикселей по стороне.',
    );
  }
}
