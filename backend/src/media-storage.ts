import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { del, get, put } from '@vercel/blob';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

type Variant = 'main' | 'thumbnail';

export interface MediaStorage {
  put(id: string, variant: Variant, data: Buffer): Promise<void>;
  get(id: string, variant: Variant): Promise<Buffer>;
  remove(id: string): Promise<void>;
  close?(): void;
}

const key = (id: string, variant: Variant) => id + '-' + variant + '.webp';

export function diskMediaStorage(directory: string): MediaStorage {
  return {
    async put(id, variant, data) {
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, key(id, variant)), data);
    },
    get: (id, variant) => readFile(join(directory, key(id, variant))),
    async remove(id) {
      await Promise.all([
        rm(join(directory, key(id, 'main')), { force: true }),
        rm(join(directory, key(id, 'thumbnail')), { force: true }),
      ]);
    },
  };
}

export function configuredMediaStorage(env: NodeJS.ProcessEnv): MediaStorage {
  if (!env.MEDIA_S3_BUCKET) {
    if (env.MEDIA_S3_ENDPOINT)
      throw new Error('MEDIA_S3_BUCKET is required with MEDIA_S3_ENDPOINT');
    if (env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN) {
      return {
        async put(id, variant, data) {
          await put(key(id, variant), data, {
            access: 'private',
            allowOverwrite: true,
            addRandomSuffix: false,
            contentType: 'image/webp',
          });
        },
        async get(id, variant) {
          const photo = await get(key(id, variant), { access: 'private' });
          if (photo?.statusCode !== 200) throw new Error('Stored photo is unavailable');
          return Buffer.from(await new Response(photo.stream).arrayBuffer());
        },
        async remove(id) {
          await del([key(id, 'main'), key(id, 'thumbnail')]);
        },
      };
    }
    const directory =
      env.MEDIA_DIRECTORY || fileURLToPath(new URL('../.media.local', import.meta.url));
    return diskMediaStorage(directory);
  }
  const Bucket = env.MEDIA_S3_BUCKET;
  const client = new S3Client({
    endpoint: env.MEDIA_S3_ENDPOINT,
    region: env.AWS_REGION || 'us-east-1',
    forcePathStyle: Boolean(env.MEDIA_S3_ENDPOINT),
    maxAttempts: 2,
  });
  return {
    async put(id, variant, Body) {
      await client.send(
        new PutObjectCommand({ Bucket, Key: key(id, variant), Body, ContentType: 'image/webp' }),
        { abortSignal: AbortSignal.timeout(8000) },
      );
    },
    async get(id, variant) {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key: key(id, variant) }), {
        abortSignal: AbortSignal.timeout(8000),
      });
      if (!Body) throw new Error('Image object is empty');
      return Buffer.from(await Body.transformToByteArray());
    },
    async remove(id) {
      await Promise.all(
        (['main', 'thumbnail'] as const).map((variant) =>
          client.send(new DeleteObjectCommand({ Bucket, Key: key(id, variant) }), {
            abortSignal: AbortSignal.timeout(8000),
          }),
        ),
      );
    },
    close: () => client.destroy(),
  };
}
