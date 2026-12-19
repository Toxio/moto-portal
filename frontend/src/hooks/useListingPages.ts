import { useCallback, useEffect, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { delay } from '@/lib/utils';
import { ApiError, apiUrl, requestJson, type ResponseBody } from '@/lib/api';

type ItemsByPath = {
  '/api/v1/listings': ResponseBody<'/api/v1/listings'>['items'][number];
  '/api/v1/search': ResponseBody<'/api/v1/search'>['items'][number];
  '/api/v1/me/listings': ResponseBody<'/api/v1/me/listings'>['items'][number];
};
type PagePath = keyof ItemsByPath;
export type ListingPage<Item> = {
  catalogQuery?: string;
  aiUnavailable?: boolean;
  aiRateLimited?: boolean;
  related?: ResponseBody<'/api/v1/search'>['related'];
  items: Item[];
  total: number;
  nextCursor: string | null;
};

export function needsCurrency(catalogQuery: string) {
  const params = new URLSearchParams(catalogQuery);
  return (params.has('minPrice') || params.has('maxPrice')) && !params.has('currency');
}

export function useListingPages<Path extends PagePath>(
  path: Path,
  query = '',
  initialPage?: ListingPage<ItemsByPath[Path]>,
  loadMoreLimit?: number,
) {
  type Item = ItemsByPath[Path];
  const [data, setData] = useState(initialPage);
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(!initialPage);
  const active = useRef<AbortController | null>(null);

  const load = useCallback(
    async (cursor?: string) => {
      if (active.current) return;
      const controller = new AbortController();
      active.current = controller;
      setLoading(true);
      setError(undefined);
      try {
        const params = new URLSearchParams(query);
        if (cursor) {
          params.set('cursor', cursor);
          if (loadMoreLimit !== undefined) params.set('limit', String(loadMoreLimit));
        }
        const fetchPage = () =>
          requestJson<ListingPage<Item>>(apiUrl(path, params.toString()), {
            signal: controller.signal,
          });
        const page = await fetchPage().catch(async (error: unknown) => {
          const transient =
            error instanceof TypeError || (error instanceof ApiError && error.status >= 500);
          if (path !== '/api/v1/search' || cursor || !transient || controller.signal.aborted)
            throw error;
          await delay(500);
          controller.signal.throwIfAborted();
          return fetchPage();
        });
        if (!controller.signal.aborted) {
          if (!cursor) {
            const type = params.get('type');
            const catalogSearch =
              path === '/api/v1/listings' &&
              (type === 'motorcycle' || type === 'part' || type === 'gear') &&
              [...params.keys()].some((key) => key !== 'type' && key !== 'limit');
            if (
              catalogSearch ||
              (path === '/api/v1/search' &&
                params.get('q')?.trim() &&
                (!page.catalogQuery ||
                  (params.get('view') === 'cards' && !needsCurrency(page.catalogQuery))))
            ) {
              const total = page.total + (page.related?.length ?? 0);
              track('search_completed', {
                search_area: catalogSearch ? type : 'portal',
                search_outcome: total ? 'found' : 'empty',
              });
            }
          }
          setData((previous) => {
            if (!cursor || !previous) return page;
            const items = new Map(previous.items.map((item) => [item.id, item]));
            for (const item of page.items) items.set(item.id, item);
            return { ...page, related: previous.related, items: [...items.values()] };
          });
        }
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason : new Error('Request failed'));
      } finally {
        if (active.current === controller) {
          active.current = null;
          setLoading(false);
        }
      }
    },
    [path, query, loadMoreLimit],
  );

  useEffect(() => {
    if (!initialPage) void load();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [load, initialPage]);

  const more = () => {
    if (data?.nextCursor) void load(data.nextCursor);
  };
  return {
    data,
    loading,
    error,
    more,
    retry: () => void load(data?.nextCursor ?? undefined),
    reload: () => {
      active.current?.abort();
      active.current = null;
      setData(undefined);
      void load();
    },
  };
}
