import type { paths } from '@/generated/api';
import { ApiError } from '@/lib/api';
import { useApiGet } from './useApiGet';

export type ListingQuery = NonNullable<paths['/api/v1/listings']['get']['parameters']['query']>;
export function useListings(filters: ListingQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return useApiGet('/api/v1/listings', params.toString());
}

export function useListing(id: string) {
  const request = useApiGet('/api/v1/listings/{id}', '', id);
  return {
    ...request,
    notFound: request.error instanceof ApiError && request.error.status === 404,
  };
}

export function useListingFacets(type: ListingQuery['type'], gearKind?: ListingQuery['gearKind']) {
  return useApiGet(
    '/api/v1/listings/facets',
    type ? new URLSearchParams({ type, ...(gearKind && { gearKind }) }).toString() : '',
  );
}

export function useBikeParts() {
  return useApiGet('/api/v1/parts');
}
