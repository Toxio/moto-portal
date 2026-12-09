import { useLayoutEffect, useRef, useState } from 'react';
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

const viewerButton =
  'grid size-11 shrink-0 place-items-center rounded-full text-2xl text-white hover:bg-white/15 focus-visible:outline-2';

function PhotoViewer({
  src,
  title,
  index,
  count,
  move,
  onClose,
}: {
  src: string;
  title: string;
  index: number;
  count: number;
  move: (step: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    element.showModal();
    root.style.overflow = 'hidden';
    return () => {
      element.close();
      root.style.overflow = previousOverflow;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={t('Фотографии объявления') + ' · ' + title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (count > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault();
          move(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-zinc-950 text-white backdrop:bg-black open:flex open:flex-col"
    >
      <div className="flex items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        {count > 1 && (
          <>
            <button
              type="button"
              className={viewerButton}
              aria-label={t('Предыдущее фото')}
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <span aria-live="polite" className="text-sm tabular-nums">
              {index + 1} / {count}
            </span>
            <button
              type="button"
              className={viewerButton}
              aria-label={t('Следующее фото')}
              onClick={() => move(1)}
            >
              ›
            </button>
          </>
        )}
        <button
          type="button"
          autoFocus
          aria-label={t('Закрыть')}
          className={viewerButton + ' ml-auto'}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <img
        src={src}
        alt={title}
        draggable={false}
        className="min-h-0 w-full flex-1 touch-pinch-zoom object-contain pb-[env(safe-area-inset-bottom)]"
        onTouchStart={(event) => {
          const point = event.touches[0];
          swipe.current =
            event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchCancel={() => {
          swipe.current = null;
        }}
        onTouchEnd={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (
            !start ||
            count < 2 ||
            event.touches.length ||
            (window.visualViewport?.scale ?? 1) > 1
          )
            return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) >= 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) move(dx < 0 ? 1 : -1);
        }}
      />
    </dialog>
  );
}
