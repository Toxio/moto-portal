import { useState, useCallback } from 'react';
import { getJson, type ResponseBody } from '@/lib/api';
import { usePolling } from '@/features/messaging/usePolling';

export function useMapBikers(query: string) {
  const [page, setPage] = useState<{ query: string; data: ResponseBody<'/api/v1/map/bikers'> }>();
  const read = useCallback(
    async (signal: AbortSignal) => {
      if (!query) return;
      const data = await getJson('/api/v1/map/bikers', signal, query);
      if (!signal.aborted) setPage({ query, data });
    },
    [query],
  );
  const { error, refresh } = usePolling(read, 15000);
  return { data: !error && query === page?.query ? page.data : undefined, error, refresh };
}
