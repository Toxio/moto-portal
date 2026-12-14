import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';

export function isUnavailable(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

// Start the next poll after the response so a slow connection cannot reorder pages.
export function usePolling(
  read: ((signal: AbortSignal) => Promise<void>) | null,
  intervalMs = 5000,
) {
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!read) return;
    const run = read;
    const controller = new AbortController();
    let timer: number;
    let busy = false;
    let firstRead = true;
    async function poll() {
      if (busy || (!firstRead && document.hidden) || controller.signal.aborted) return;
      firstRead = false;
      window.clearTimeout(timer);
      busy = true;
      try {
        await run(controller.signal);
        if (!controller.signal.aborted) setError(null);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason);
        if (isUnavailable(reason)) return;
      } finally {
        busy = false;
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, intervalMs);
    }
    void poll();
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('online', poll);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('online', poll);
    };
  }, [read, attempt, intervalMs]);

  return { error, refresh };
}
