import { useEffect } from 'react';
import { requestJson } from '@/lib/api';

const renewAfterMs = 3 * 60_000;
const presenceKey = (userId: string) => 'la-moto-chat-presence:' + userId;

export function forgetChatPresence(userId: string) {
  try {
    localStorage.removeItem(presenceKey(userId));
  } catch {
    // The per-tab timestamp is discarded when the account menu unmounts.
  }
}

export function useChatPresence(userId: string) {
  useEffect(() => {
    const key = presenceKey(userId);
    let active: AbortController | undefined;
    let lastSuccess = 0;

    // Hold the lock while visible. If this tab closes, another visible tab takes over.
    function maintain(signal: AbortSignal) {
      return new Promise<void>((release) => {
        if (signal.aborted) return release();
        let timer: number;
        signal.addEventListener(
          'abort',
          () => {
            window.clearTimeout(timer);
            release();
          },
          { once: true },
        );
        async function renew() {
          try {
            lastSuccess = Math.max(lastSuccess, Number(localStorage.getItem(key)) || 0);
          } catch {
            // The in-memory timestamp still throttles this tab when storage is disabled.
          }
          const age = Date.now() - lastSuccess;
          if (age >= 0 && age < renewAfterMs) {
            timer = window.setTimeout(renew, renewAfterMs - age);
            return;
          }
          let delay = renewAfterMs;
          try {
            await requestJson('/api/v1/me/conversations/presence', { method: 'POST', signal });
            if (signal.aborted) return;
            lastSuccess = Date.now();
            try {
              localStorage.setItem(key, String(lastSuccess));
            } catch {
              // Sharing the timestamp on handover is optional.
            }
          } catch {
            // Retry before the five-minute server lease expires.
            delay = 60_000;
          }
          if (!signal.aborted) timer = window.setTimeout(renew, delay);
        }
        void renew();
      });
    }
    function stop() {
      active?.abort();
      active = undefined;
    }
    function sync() {
      if (document.hidden || !navigator.onLine) return stop();
      if (active) return;
      active = new AbortController();
      const { signal } = active;
      if (navigator.locks) {
        void navigator.locks
          .request(key, { signal }, () => maintain(signal))
          .catch(() => {
            if (!signal.aborted) void maintain(signal);
          });
      } else void maintain(signal);
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('offline', stop);
    window.addEventListener('online', sync);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('offline', stop);
      window.removeEventListener('online', sync);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', sync);
    };
  }, [userId]);
}
