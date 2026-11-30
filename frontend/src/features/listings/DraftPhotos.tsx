import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { listingDraftApi, type ListingDraft } from './listingDraft';

export type RunDraftAction = (action: () => Promise<void>) => void;

interface Props {
  draft: ListingDraft;
  run: RunDraftAction;
  onUpdate: (draft: ListingDraft) => void;
  onPreview: () => void;
}

// Leave room below the Vercel Function request limit while accepting originals up to 8 MiB.
function isPhonePhoto(file: File) {
  return /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}
async function uploadBody(original: File): Promise<Blob> {
  const file = isPhonePhoto(original)
    ? await (
        await import('heic-to/csp')
      ).heicTo({ blob: original, type: 'image/jpeg', quality: 0.9 })
    : original;
  if (file.size <= 4 * 1024 * 1024) return file;
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (Math.max(width, height) > 12000 || width * height > 32_000_000)
      throw new Error('Image exceeds dimensions');
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.88),
    );
    if (!blob || blob.size > 4 * 1024 * 1024) throw new Error('Image conversion failed');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function DraftPhotos({ draft, run, onUpdate, onPreview }: Props) {
  const [fileError, setFileError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const maxMb = draft.fields.type === 'motorcycle' ? 5 : 8;
  const media = draft.media;
  const ids = media.map((m) => m.id);
  const ready =
    (draft.fields.type === 'motorcycle' || media.length > 0) &&
    media.every((m) => m.status === 'ready');

  function upload(file: File | undefined, pendingId?: string) {
    if (!file) return;
    if (
      (!isPhonePhoto(file) && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) ||
      !file.size ||
      file.size > maxMb * 1024 * 1024
    ) {
      setFileError(`Выберите фотографию JPEG, PNG, WebP, HEIC или HEIF размером до ${maxMb} МБ.`);
      return;
    }
    setFileError('');
    run(async () => {
      setUploading(true);
      let mediaId = pendingId;
      try {
        const body = await uploadBody(file).catch(() => null);
        if (!body) {
          setFileError(
            'Не удалось подготовить фото. Выберите JPEG, PNG, WebP, HEIC или HEIF до 32 Мп и 12 000 пикселей по каждой стороне.',
          );
          return;
        }
        let url: string;
        if (pendingId) {
          url =
            '/api/v1/listing-drafts/' +
            encodeURIComponent(draft.id) +
            '/media/' +
            encodeURIComponent(pendingId) +
            '?version=' +
            draft.version;
        } else {
          const intent = await listingDraftApi.reservePhoto(draft);
          url = intent.uploadUrl;
          mediaId = intent.mediaId;
        }
        onUpdate(await listingDraftApi.uploadPhoto(url, body));
      } catch (error) {
        // The reservation or upload may have succeeded before its response was lost.
        const current = await listingDraftApi.open(draft.id);
        onUpdate(current);
        if (!mediaId || !current.media.some((m) => m.id === mediaId && m.status === 'ready'))
          throw error;
      } finally {
        setUploading(false);
      }
    });
  }
  function reorder(next: string[]) {
    run(async () => {
      onUpdate(await listingDraftApi.orderPhotos(draft, next));
      setRemoveId(null);
    });
  }
  function move(index: number, to: number) {
    const next = [...ids];
    next.splice(to, 0, ...next.splice(index, 1));
    reorder(next);
  }

  return (
    <div className="space-y-4">
      <p className="text-muted text-sm">
        До 8 фотографий в формате JPEG, PNG, WebP, HEIC или HEIF, до {maxMb} МБ каждая. Первое фото
        станет обложкой. Меняйте порядок перетаскиванием или стрелками.
      </p>
      <ol className="grid grid-cols-2 items-start gap-2 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => {
          const photo = media[index];
          if (!photo || photo.status === 'pending')
            return (
              <li key={photo?.id ?? index} className="flex min-w-0 flex-col gap-1">
                <label
                  className={`focus-within:ring-accent hover:border-accent flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center text-sm focus-within:ring-2 ${index === media.length ? 'bg-accent/10 border-accent/60 font-semibold' : 'bg-secondary/40 border-white/20'}`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-6 w-6 fill-none stroke-current"
                  >
                    <path d="M3 7h4l2-3h6l2 3h4v13H3z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                  {photo ? 'Повторить загрузку' : index === media.length ? 'Добавить фото' : null}
                  <input
                    type="file"
                    className="sr-only"
                    aria-label={photo ? 'Повторить загрузку' : 'Добавить фото'}
                    accept="image/jpeg,image/png,image/webp,.heic,.heif"
                    onChange={(e) => {
                      upload(e.target.files?.[0], photo?.id);
                      e.target.value = '';
                    }}
                  />
                </label>
                {photo && (
                  <button
                    type="button"
                    onClick={() => reorder(ids.filter((id) => id !== photo.id))}
                  >
                    Убрать
                  </button>
                )}
              </li>
            );
          return (
            <li
              key={photo.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', photo.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = ids.indexOf(e.dataTransfer.getData('text/plain'));
                if (from >= 0 && from !== index) move(from, index);
              }}
              className="bg-secondary/50 overflow-hidden rounded-xl border border-white/10"
            >
              <div className="relative">
                <img
                  src={photo.thumbnailUrl}
                  alt={'Фото ' + (index + 1)}
                  className="aspect-[4/3] w-full object-scale-down"
                />
                {index === 0 && (
                  <span className="absolute bottom-1 left-1 rounded bg-black/80 px-2 text-xs">
                    Обложка
                  </span>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-2 p-2 text-xs">
                {index > 0 && (
                  <button
                    type="button"
                    aria-label="Переместить раньше"
                    onClick={() => move(index, index - 1)}
                  >
                    ←
                  </button>
                )}
                {index < media.length - 1 && (
                  <button
                    type="button"
                    aria-label="Переместить позже"
                    onClick={() => move(index, index + 1)}
                  >
                    →
                  </button>
                )}
                {index > 0 && (
                  <button type="button" onClick={() => move(index, 0)}>
                    На обложку
                  </button>
                )}
                <button type="button" onClick={() => setRemoveId(photo.id)}>
                  Убрать
                </button>
                {removeId === photo.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => reorder(ids.filter((id) => id !== photo.id))}
                    >
                      Да, убрать
                    </button>
                    <button type="button" onClick={() => setRemoveId(null)}>
                      Отмена
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {uploading && (
        <p role="status" className="text-muted text-sm">
          Загружаем и обрабатываем фото…
        </p>
      )}
      {fileError && (
        <p className="text-sm text-red-300" role="alert">
          {fileError}
        </p>
      )}
      <Button type="button" disabled={!ready} onClick={onPreview}>
        К предпросмотру
      </Button>
    </div>
  );
}
