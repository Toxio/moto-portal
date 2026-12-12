import { useState } from 'react';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { t } from '@/lib/language';
import { listingThumbnailUrl } from '@/lib/listingThumbnail';
import { ListingPhoto } from './ListingPhoto';

export function ListingGallery({ title, urls }: { title: string; urls: string[] }) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const src = urls[index] ?? urls[0];
  const move = (step: number) =>
    setIndex((current) => (current + step + urls.length) % urls.length);
  return (
    <>
      <a
        href={src}
        aria-label={t('Открыть фото на весь экран')}
        aria-haspopup="dialog"
        className="relative block cursor-zoom-in"
        onClick={(event) => {
          if (
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            typeof HTMLDialogElement === 'undefined' ||
            !HTMLDialogElement.prototype.showModal
          )
            return;
          event.preventDefault();
          setExpanded(true);
        }}
      >
        <ListingPhoto src={src} alt={title} />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3 bottom-3 grid size-8 place-items-center rounded-full bg-black/70 text-white"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            className="size-4"
          >
            <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
          </svg>
        </span>
      </a>
      {expanded && (
        <PhotoViewer
          src={src}
          title={title}
          index={index}
          count={urls.length}
          move={move}
          onClose={() => setExpanded(false)}
        />
      )}
      {urls.length > 1 && (
        <div className="flex flex-wrap gap-2 p-3" aria-label={t('Фотографии объявления')}>
          {urls.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t('Показать фото ') + (i + 1)}
              aria-pressed={i === index}
              className={
                'overflow-hidden rounded border-2 ' +
                (i === index ? 'border-accent' : 'border-transparent')
              }
            >
              <img
                src={listingThumbnailUrl(url)}
                alt=""
                loading="lazy"
                fetchPriority="low"
                className="h-12 w-16 object-scale-down"
              />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
