import { useState, useCallback, useEffect } from 'react';
import { type ResponseBody } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { followMap } from '@/features/map/mapLive';

export function useMapBikers(query: string) {
  const { user } = useAuth();
  const key = JSON.stringify([query, user?.id]);
  const [page, setPage] = useState<{
    key: string;
    data?: ResponseBody<'/api/v1/map/bikers'>;
    error?: unknown;
  }>();
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    if (!query) return;
    let stop: (() => void) | undefined;
    function resume() {
      stop?.();
      stop = undefined;
      if (!navigator.onLine) {
        setPage({ key, error: new Error('Offline') });
        return;
      }
      if (!document.hidden)
        stop = followMap(
          query,
          (data) => setPage({ key, data }),
          (error) => setPage({ key, error }),
        );
    }
    resume();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    window.addEventListener('offline', resume);
    return () => {
      stop?.();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', resume);
    };
  }, [query, key, attempt]);
  return {
    data: page?.key === key ? page.data : undefined,
    error: page?.key === key ? page.error : undefined,
    refresh,
  };
}
