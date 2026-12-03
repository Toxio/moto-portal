import { useLanguage } from './useLanguage';
import { useEffect, useState } from 'react';
import { getJson, type GetPath, type ResponseBody } from '@/lib/api';

type RequestState<T> = { data: T; error?: never } | { data?: never; error: Error };

const localizedPaths: ReadonlySet<GetPath> = new Set([
  '/api/v1/parts',
  '/api/v1/map/places',
  '/api/v1/me/map-places',
  '/api/v1/map/place-types',
  '/api/v1/gear-dictionaries',
  '/api/v1/motorcycle-brands',
  '/api/v1/motorcycle-types',
  '/api/v1/motorcycle-types/with-images',
  '/api/v1/journal/models',
  '/api/v1/journal/models/{id}',
  '/api/v1/journal/videos',
]);

export function useApiGet<P extends GetPath>(
  path: P,
  query = '',
  id?: string,
  enabled = true,
  retainDataKey?: string,
) {
  const language = useLanguage();
  const requestLanguage = localizedPaths.has(path) ? language : undefined;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    retainDataKey?: string;
    state: RequestState<ResponseBody<P>>;
  }>();
  const key = JSON.stringify([path, query, id, attempt]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    getJson(path, controller.signal, query, id).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, retainDataKey, state: { data } });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ key, retainDataKey, state: { error } });
      },
    );
    return () => controller.abort();
  }, [path, query, id, attempt, key, enabled, requestLanguage, retainDataKey]);

  const state = enabled && result?.key === key ? result.state : undefined;
  return {
    data:
      state?.data ??
      (enabled && !state && retainDataKey !== undefined && retainDataKey === result?.retainDataKey
        ? result.state.data
        : undefined),
    error: state?.error,
    loading: enabled && state === undefined,
    retry: () => setAttempt((a) => a + 1),
  };
}
