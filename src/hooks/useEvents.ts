import { mockEvents } from '@/mocks/events';
import { useMockCollection } from './useMockCollection';

export function useEvents() {
  const { items, loading } = useMockCollection(mockEvents);
  return { events: items, loading };
}
