import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';

export function isUnavailable(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

// Start the next poll after the response so a slow connection cannot reorder pages.
export function usePolling(
  read: ((signal: AbortSignal) => Promise<void | string>) | null,
  intervalMs = 5000,
  maxIntervalMs = intervalMs,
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
    let previousSnapshot: string | undefined;
    let unchangedOnce = false;
    let delay = intervalMs;
    function resetDelay() {
      previousSnapshot = undefined;
      unchangedOnce = false;
      delay = intervalMs;
    }
    async function poll() {
      if (busy || (!firstRead && document.hidden) || controller.signal.aborted) return;
      firstRead = false;
      window.clearTimeout(timer);
      busy = true;
      try {
        const snapshot = await run(controller.signal);
        // A reader can return a snapshot to slow down after two unchanged responses.
        const unchanged = typeof snapshot === 'string' && snapshot === previousSnapshot;
        delay = unchanged && unchangedOnce ? Math.min(delay * 2, maxIntervalMs) : intervalMs;
        unchangedOnce = unchanged;
        previousSnapshot = typeof snapshot === 'string' ? snapshot : undefined;
        if (!controller.signal.aborted) setError(null);
      } catch (reason) {
        resetDelay();
        if (!controller.signal.aborted) setError(reason);
        if (isUnavailable(reason)) return;
      } finally {
        busy = false;
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, delay);
    }
    function resume() {
      if (document.hidden) return;
      resetDelay();
      void poll();
    }
    void poll();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [read, attempt, intervalMs, maxIntervalMs]);

  return { error, refresh };
}
