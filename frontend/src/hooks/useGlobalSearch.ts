import { useApiGet } from './useApiGet';

export function useGlobalSearch(query: string, cursor: string | null) {
  const params = new URLSearchParams({ q: query });
  if (cursor) params.set('cursor', cursor);
  return useApiGet('/api/v1/search', params.toString());
}
