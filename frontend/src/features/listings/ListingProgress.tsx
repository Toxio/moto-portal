import { t } from '@/lib/language';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/Button';

type Props = {
  page: { items: readonly unknown[]; total: number; nextCursor: string | null };
  loading: boolean;
  failed: boolean;
  more: () => void;
  autoLoad?: boolean;
};

export function ListingProgress({ page, loading, failed, more, autoLoad = true }: Props) {
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      !autoLoad ||
      !sentinel.current ||
      !page.nextCursor ||
      loading ||
      failed ||
      !window.IntersectionObserver
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          more();
        }
      },
      { rootMargin: '0px 0px 500px 0px' },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [page.nextCursor, loading, failed, more, autoLoad]);

  if (page.total === 0) return null;

  return (
    <div ref={sentinel} className="mt-5 space-y-2 text-center">
      <p role="status" className="text-muted text-sm">
        Показано {page.items.length}
        {t(' из ')}
        {page.total}
      </p>
      {page.nextCursor && !failed && (
        <Button variant="secondary" size="sm" disabled={loading} onClick={more}>
          {loading ? t('Загружаем…') : t('Показать ещё')}
        </Button>
      )}
    </div>
  );
}
