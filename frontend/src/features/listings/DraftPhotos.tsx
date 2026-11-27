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

export function DraftPhotos({ draft, run, onUpdate, onPreview }: Props) {
  const [fileError, setFileError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const media = draft.media;
  const ids = media.map((m) => m.id);
  const ready = media.length > 0 && media.every((m) => m.status === 'ready');

  function upload(file: File | undefined, pendingId?: string) {
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      !file.size ||
      file.size > 8 * 1024 * 1024
    ) {
      setFileError('Выберите фотографию JPEG, PNG или WebP размером до 8 МБ.');
      return;
    }
    setFileError('');
    run(async () => {
      setUploading(true);
      let mediaId = pendingId;
      try {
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
        onUpdate(await listingDraftApi.uploadPhoto(url, file));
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
        До 8 фотографий в формате JPEG, PNG или WebP, до 8 МБ каждая. Первая станет обложкой.
      </p>
      {media.length > 0 && (
        <ol className="space-y-2">
          {media.map((photo, index) => (
            <li key={photo.id} className="bg-secondary/50 rounded-lg border border-white/10 p-3">
              <div className="flex items-center gap-3">
                {photo.status === 'ready' ? (
                  <img
                    className="h-14 w-20 rounded object-cover"
                    src={photo.thumbnailUrl}
                    alt={'Фото ' + (index + 1)}
                  />
                ) : (
                  <span className="text-muted text-sm">Фото не загружено</span>
                )}
                <span className="flex-1 text-sm font-medium">
                  {index === 0 ? 'Обложка' : 'Фото ' + (index + 1)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRemoveId(photo.id)}
                >
                  Убрать
                </Button>
              </div>
              {photo.status === 'pending' && (
                <label className="mt-3 grid gap-1 text-sm">
                  Загрузить фото повторно
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      upload(e.target.files?.[0], photo.id);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
              {media.length > 1 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {index > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => move(index, 0)}
                    >
                      Сделать обложкой
                    </Button>
                  )}
                  {index > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => move(index, index - 1)}
                    >
                      Раньше
                    </Button>
                  )}
                  {index < media.length - 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => move(index, index + 1)}
                    >
                      Позже
                    </Button>
                  )}
                </div>
              )}
              {removeId === photo.id && (
                <div className="mt-2 flex items-center gap-2 text-sm">
                  Убрать это фото?
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => reorder(ids.filter((id) => id !== photo.id))}
                  >
                    Да
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setRemoveId(null)}>
                    Отмена
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {media.length < 8 && (
        <label className="grid gap-2 text-sm font-medium">
          Добавить фотографию
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="text-muted file:bg-secondary rounded-lg border border-dashed border-white/20 p-3 text-sm file:mr-3 file:rounded file:border-none file:px-3 file:py-1 file:text-white"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      )}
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
