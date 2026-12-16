import { t } from '@/lib/language';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';

type Props = {
  page: { items: readonly unknown[]; total: number; nextCursor: string | null };
  loading: boolean;
  failed: boolean;
  more: () => void;
  autoLoad?: boolean;
  allListingsHref?: string;
};

export function ListingProgress({
  page,
  loading,
  failed,
  more,
  autoLoad = true,
  allListingsHref,
}: Props) {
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
      <div className="flex flex-col items-center gap-2 [overflow-anchor:none]">
        {page.nextCursor && !failed && (
          <Button variant="secondary" size="sm" disabled={loading} onClick={more}>
            {loading ? t('Загружаем…') : t('Показать ещё')}
          </Button>
        )}
        {allListingsHref && (
          <Link to={allListingsHref} className="text-accent text-sm hover:underline">
            {t('Показать все')} →
          </Link>
        )}
      </div>
    </div>
  );
}
