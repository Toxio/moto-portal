import { useApiGet } from './useApiGet';
export function useEvents(period = 'upcoming', limit?: number) {
  const result = useApiGet(
    '/api/v1/events',
    new URLSearchParams({ period, ...(limit && { limit: String(limit) }) }).toString(),
  );
  return { ...result, events: result.data?.items ?? [] };
}
