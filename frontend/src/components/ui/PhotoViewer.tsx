import { useLayoutEffect, useRef } from 'react';
import { t } from '@/lib/language';

const viewerButton =
  'grid size-11 shrink-0 place-items-center rounded-full text-2xl text-white hover:bg-white/15 focus-visible:outline-2';

export function PhotoViewer({
  src,
  title,
  index = 0,
  count = 1,
  move,
  onClose,
}: {
  src: string;
  title: string;
  index?: number;
  count?: number;
  move?: (step: number) => void;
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
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (count > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault();
          move?.(event.key === 'ArrowLeft' ? -1 : 1);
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
              onClick={() => move?.(-1)}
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
              onClick={() => move?.(1)}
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
          if (Math.abs(dx) >= 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) move?.(dx < 0 ? 1 : -1);
        }}
      />
    </dialog>
  );
}
