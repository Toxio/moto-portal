import { useEffect, useState } from 'react';
import type { Listing } from '@/lib/types';
import { delay } from '@/lib/utils';
import { mockListings } from '@/mocks/listings';
import { useMockCollection } from './useMockCollection';

export function useListings() {
  const { items, loading } = useMockCollection(mockListings);
  return { listings: items, loading };
}

export function useListing(id: string) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    delay(200).then(() => {
      setListing(mockListings.find((l) => l.id === id) ?? null);
      setLoading(false);
    });
  }, [id]);

  return { listing, loading };
}
