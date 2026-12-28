import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { usePolling } from '@/features/messaging/usePolling';
import { getJson, requestJson } from '@/lib/api';
import { SelectionContext, savedPath, compareLimit } from './selection';

const key = 'la-moto-compare-listings';
function readCompared(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(ids)
      ? [
          ...new Set(
            ids.filter(
              (v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200,
            ),
          ),
        ].slice(0, compareLimit)
      : [];
  } catch {
    return [];
  }
}
const empty = new Map<string, number>();
export function SelectionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [compared, setCompared] = useState(readCompared);
  const [state, setState] = useState<{ owner: string; ids: Map<string, number> }>();
  const writes = useRef(0);
  const lastRead = useRef<{ owner: string; at: number }>();
  const changeKey = 'la-moto-favorites-changed:' + userId;
  const read = useCallback(
    async (signal: AbortSignal) => {
      if (!userId) return;
      // Returning to a tab can dispatch both focus and visibilitychange.
      if (lastRead.current?.owner === userId && performance.now() - lastRead.current.at < 1000)
        return;
      const generation = writes.current;
      const result = await getJson(savedPath, signal);
      if (signal.aborted || generation !== writes.current) return;
      lastRead.current = { owner: userId, at: performance.now() };
      setState((current) => {
        if (
          current?.owner === userId &&
          current.ids.size === result.items.length &&
          result.items.every((row) => current.ids.get(row.id) === row.unreadVersion)
        )
          return current;
        return {
          owner: userId,
          ids: new Map(result.items.map((row) => [row.id, row.unreadVersion])),
        };
      });
    },
    [userId],
  );
  const { error, refresh } = usePolling(userId ? read : null, null);
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key || e.key === null) setCompared(readCompared());
      if (userId && e.key === changeKey) {
        writes.current++;
        lastRead.current = undefined;
        refresh();
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [userId, changeKey, refresh]);
  function favoritesChanged() {
    lastRead.current = undefined;
    try {
      localStorage.setItem(changeKey, crypto.randomUUID());
    } catch {
      // Other tabs can still refresh when they come to the foreground.
    }
    refresh();
  }
  const saved = userId && state?.owner === userId ? state.ids : empty;
  function toggleCompare(id: string) {
    const next = compared.includes(id)
      ? compared.filter((v) => v !== id)
      : compared.length < compareLimit
        ? [...compared, id]
        : compared;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Keep the selection for this visit. */
    }
    setCompared(next);
  }
  async function setFavorite(id: string, save: boolean) {
    if (!userId) return;
    await requestJson(savedPath + '/' + encodeURIComponent(id), {
      method: save ? 'PUT' : 'DELETE',
    });
    writes.current++;
    setState((current) => {
      if (current?.owner !== userId) return current;
      const ids = new Map(current.ids);
      if (save) ids.set(id, ids.get(id) ?? 0);
      else ids.delete(id);
      return { owner: userId, ids };
    });
    favoritesChanged();
  }
  async function markRead(id: string, version: number) {
    await requestJson(savedPath + '/' + encodeURIComponent(id) + '/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
    });
    writes.current++;
    setState((current) => {
      if (!current || current.owner !== userId || current.ids.get(id) !== version) return current;
      const ids = new Map(current.ids);
      ids.set(id, 0);
      return { ...current, ids };
    });
    favoritesChanged();
  }
  return (
    <SelectionContext.Provider
      value={{
        compared,
        toggleCompare,
        saved,
        ready: !!userId && state?.owner === userId,
        loadFailed: !!error,
        newDrops: [...saved.values()].filter(Boolean).length,
        setFavorite,
        markRead,
        refresh,
      }}
    >
      {children}
    </SelectionContext.Provider>
  );
}
