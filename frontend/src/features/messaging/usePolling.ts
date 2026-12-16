import { useCallback, useEffect, useRef, useState } from 'react';
import {
  chatLiveConnected,
  communityLiveConnected,
  onChatChange,
  watchCommunity,
} from './chatLive';
import { ApiError } from '@/lib/api';

export function isUnavailable(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

// Start the next poll after the response so a slow connection cannot reorder pages.
export function usePolling(
  read: ((signal: AbortSignal) => Promise<void | string>) | null,
  intervalMs: number | null = 5000,
  maxIntervalMs = intervalMs ?? 60000,
  liveScope?: string,
) {
  const [error, setError] = useState<unknown>(null);
  const resumeRead = useRef<() => void>();
  const refresh = useCallback(() => resumeRead.current?.(), []);

  useEffect(() => {
    if (!read) return;
    const run = read;
    const controller = new AbortController();
    let timer: number;
    let busy = false;
    let pending = false;
    let unreadNeedsSync = true;
    let previousSnapshot: string | undefined;
    let unchangedOnce = false;
    const baseDelay = intervalMs ?? maxIntervalMs;
    let delay = baseDelay;
    function resetDelay() {
      previousSnapshot = undefined;
      unchangedOnce = false;
      delay = baseDelay;
    }
    async function poll() {
      if (busy || document.hidden || controller.signal.aborted) return;
      window.clearTimeout(timer);
      busy = true;
      unreadNeedsSync = false;
      let errorDuringRead = false;
      try {
        const snapshot = await run(controller.signal);
        // A reader can return a snapshot to slow down after two unchanged responses.
        const unchanged = typeof snapshot === 'string' && snapshot === previousSnapshot;
        delay = unchanged && unchangedOnce ? Math.min(delay * 2, maxIntervalMs) : baseDelay;
        unchangedOnce = unchanged;
        previousSnapshot = typeof snapshot === 'string' ? snapshot : undefined;
        if (!controller.signal.aborted) setError(null);
      } catch (reason) {
        errorDuringRead = true;
        unreadNeedsSync = true;
        resetDelay();
        if (!controller.signal.aborted) setError(reason);
        if (isUnavailable(reason)) return;
      } finally {
        busy = false;
      }
      if (controller.signal.aborted) return;
      if (pending) {
        pending = false;
        timer = window.setTimeout(poll, 0);
      } else if (
        liveScope &&
        (liveScope === 'community' ? communityLiveConnected() : chatLiveConnected()) &&
        !errorDuringRead
      ) {
        // Metadata such as online presence can expire without a message event.
        if (liveScope !== 'unread' && liveScope !== 'community')
          timer = window.setTimeout(poll, 120000);
      } else if (intervalMs !== null || errorDuringRead) timer = window.setTimeout(poll, delay);
    }
    function resume() {
      if (document.hidden) return;
      resetDelay();
      if (busy) pending = true;
      else void poll();
    }
    function liveChange() {
      unreadNeedsSync = true;
      resume();
    }
    const unsubscribe =
      liveScope === 'community'
        ? watchCommunity(resume)
        : liveScope && onChatChange(liveScope === 'unread' ? 'all' : liveScope, liveChange);
    function foreground() {
      if (document.hidden) return;
      if (liveScope === 'unread' && chatLiveConnected() && !unreadNeedsSync) return;
      // Let the handshake trigger the initial badge read. HTTP still works without a socket.
      if (liveScope === 'unread' && !chatLiveConnected() && !busy) {
        window.clearTimeout(timer);
        timer = window.setTimeout(resume, 750);
      } else resume();
    }
    resumeRead.current = resume;
    foreground();
    document.addEventListener('visibilitychange', foreground);
    window.addEventListener('online', foreground);
    if (intervalMs === null) window.addEventListener('focus', foreground);
    return () => {
      if (unsubscribe) unsubscribe();
      controller.abort();
      resumeRead.current = undefined;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', foreground);
      window.removeEventListener('online', foreground);
      if (intervalMs === null) window.removeEventListener('focus', foreground);
    };
  }, [read, intervalMs, maxIntervalMs, liveScope]);

  return { error, refresh };
}
