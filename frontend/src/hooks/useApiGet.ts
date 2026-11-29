import { useEffect, useState } from 'react';
import { getJson, type GetPath, type ResponseBody } from '@/lib/api';

type RequestState<T> = { data: T; error?: never } | { data?: never; error: Error };

export function useApiGet<P extends GetPath>(path: P, query = '', id?: string, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; state: RequestState<ResponseBody<P>> }>();
  const key = JSON.stringify([path, query, id, attempt]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    getJson(path, controller.signal, query, id).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, state: { data } });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ key, state: { error } });
      },
    );
    return () => controller.abort();
  }, [path, query, id, attempt, key, enabled]);

  const state = enabled && result?.key === key ? result.state : undefined;
  return {
    data: state?.data,
    error: state?.error,
    loading: enabled && state === undefined,
    retry: () => setAttempt((a) => a + 1),
  };
}
