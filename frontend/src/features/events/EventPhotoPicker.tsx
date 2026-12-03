import { t } from '@/lib/language';
import { useEffect, useRef, useState } from 'react';
import { uploadBody, isPhonePhoto } from '@/lib/photoUpload';

export type EventPhotoFile = { id: string; name: string; body: Blob };
function PhotoPreview({ photo }: { photo: EventPhotoFile }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(photo.body);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [photo.body]);
  return src ? (
    <img
      src={src}
      alt={photo.name}
      className="aspect-[4/3] w-full rounded-lg bg-black/20 object-scale-down"
    />
  ) : null;
}
export function EventPhotoPicker({
  photos,
  onChange,
  preparing,
  setPreparing,
  linkedCover,
}: {
  photos: EventPhotoFile[];
  onChange: (photos: EventPhotoFile[]) => void;
  preparing: boolean;
  setPreparing: (busy: boolean) => void;
  linkedCover: boolean;
}) {
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  async function add(files: File[]) {
    setError('');
    if (photos.length + files.length > (linkedCover ? 12 : 13)) {
      setError(t('Можно выбрать обложку и до 12 фотографий галереи.'));
      return;
    }
    setPreparing(true);
    try {
      const additions: EventPhotoFile[] = [];
      for (const file of files) {
        if (
          !file.size ||
          file.size > 8 * 1024 * 1024 ||
          !(['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || isPhonePhoto(file))
        )
          throw new Error(t('Проверьте формат и размер файла «') + file.name + '».');
        let body: Blob;
        try {
          body = await uploadBody(file);
        } catch {
          throw new Error(
            t('Не удалось прочитать «') + file.name + t('». Попробуйте другую фотографию.'),
          );
        }
        additions.push({ id: crypto.randomUUID(), name: file.name, body });
      }
      onChange([...photos, ...additions]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Не удалось открыть файл.'));
    } finally {
      setPreparing(false);
    }
  }
  return (
    <fieldset disabled={preparing} className="min-w-0 sm:col-span-2">
      <legend className="font-medium">{t('Фотографии события')}</legend>
      <p className="mb-3 text-sm text-zinc-400">
        {linkedCover
          ? t('Обложка задана ссылкой. Выбранные файлы попадут в галерею.')
          : t('Первое фото станет обложкой. Остальные попадут в галерею.')}{' '}
        {t('До 12 фото в галерее. JPEG, PNG, WebP, HEIC или HEIF, до 8 МБ каждое.')}
      </p>
      <input
        className="sr-only"
        ref={picker}
        type="file"
        multiple
        tabIndex={-1}
        aria-label={t('Фотографии с устройства')}
        accept="image/jpeg,image/png,image/webp,.heic,.heif"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          if (files.length) void add(files);
        }}
      />
      <button
        type="button"
        onClick={() => picker.current?.click()}
        className="hover:border-accent rounded-lg border border-dashed border-white/30 px-4 py-3"
      >
        {preparing ? t('Подготавливаем фото…') : t('Добавить фото с устройства')}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-red-300">
          {error}
        </p>
      )}
      {!!photos.length && (
        <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {photos.map((photo, index) => (
            <li className="min-w-0 rounded-lg border border-white/10 p-2" key={photo.id}>
              <PhotoPreview photo={photo} />
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                {index === 0 && !linkedCover ? (
                  <span>{t('Обложка')}</span>
                ) : !linkedCover ? (
                  <button
                    type="button"
                    onClick={() => onChange([photo, ...photos.filter((p) => p !== photo)])}
                  >
                    {t('На обложку')}
                  </button>
                ) : null}
                <button
                  className="ml-auto text-zinc-300 underline"
                  type="button"
                  aria-label={t('Убрать ') + photo.name}
                  onClick={() => onChange(photos.filter((p) => p !== photo))}
                >
                  {t('Убрать')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
