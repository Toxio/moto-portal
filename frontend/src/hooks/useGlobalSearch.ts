import { useMemo } from 'react';
import type { SearchResult } from '@/lib/types';
import { mockEvents } from '@/mocks/events';
import { mockJournalModels } from '@/mocks/journal';
import { mockForumThreads } from '@/mocks/forum';
import { useApiGet } from './useApiGet';

export function useGlobalSearch(query: string, cursor: string | null) {
  const params = new URLSearchParams({ q: query });
  if (cursor) params.set('cursor', cursor);
  const listings = useApiGet('/api/v1/search', params.toString());

  const otherResults = useMemo(() => {
    if (cursor) return [];
    const q = query.toLowerCase();

    const eventResults: SearchResult[] = mockEvents
      .filter((e) => e.title.toLowerCase().includes(q))
      .map((e) => ({
        id: e.id,
        type: 'event' as const,
        title: e.title,
        subtitle: e.city,
        url: '/events',
      }));

    const journalResults: SearchResult[] = mockJournalModels
      .filter((m) => m.brand.toLowerCase().includes(q) || m.model.toLowerCase().includes(q))
      .map((m) => ({
        id: m.id,
        type: 'journal' as const,
        title: `${m.brand} ${m.model}`,
        subtitle: m.country,
        url: `/journal/${m.id}`,
      }));

    const forumResults: SearchResult[] = mockForumThreads
      .filter((t) => t.title.toLowerCase().includes(q))
      .map((t) => ({
        id: t.id,
        type: 'forum' as const,
        title: t.title,
        subtitle: t.author,
        url: `/forum/${t.categoryId}/${t.id}`,
      }));

    return [...eventResults, ...journalResults, ...forumResults];
  }, [cursor, query]);

  return { listings, otherResults };
}
