import { useEffect, useState } from 'react';

export function useMockCollection<T>(source: T[]) {
  const [items, setItems] = useState<T[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => setItems(source), 300);
    return () => window.clearTimeout(timer);
  }, [source]);

  return { items, loading: items !== source };
}
