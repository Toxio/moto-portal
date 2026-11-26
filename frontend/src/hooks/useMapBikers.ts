import { mockBikers } from '@/mocks/map';
import { useMockCollection } from './useMockCollection';

export function useMapBikers() {
  const { items, loading } = useMockCollection(mockBikers);
  return { bikers: items, loading };
}
