import { useEffect, useState } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { getJson, type ResponseBody } from '@/lib/api';
import type { Language } from '@/lib/language';

const path = '/api/v1/motorcycle-types/with-images';
type Categories = ResponseBody<typeof path>;
type Entry = { savedAt: number; data: Categories };
const memory = new Map<Language, Entry>();
const pending = new Map<Language, Promise<Entry>>();
const day = 24 * 60 * 60 * 1000;
const storageKey = (language: Language) => 'la-moto:home-categories:v1:' + language;

function cached(language: Language) {
  const entry = memory.get(language);
  if (entry) return entry;
  try {
    const raw = localStorage.getItem(storageKey(language));
    if (!raw) return;
    const saved: Entry = JSON.parse(raw);
    if (
      Number.isFinite(saved?.savedAt) &&
      Array.isArray(saved.data?.items) &&
      saved.data.items.every(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          typeof item.imageUrl === 'string',
      )
    ) {
      memory.set(language, saved);
      return saved;
    }
  } catch {
    // Storage may be disabled or contain an obsolete entry.
  }
}

function refresh(language: Language) {
  const existing = pending.get(language);
  if (existing) return existing;
  const request = getJson(path)
    .then((data) => {
      const entry = { savedAt: Date.now(), data };
      memory.set(language, entry);
      try {
        localStorage.setItem(storageKey(language), JSON.stringify(entry));
      } catch {
        // The in-memory copy still serves back navigation.
      }
      return entry;
    })
    .finally(() => pending.delete(language));
  pending.set(language, request);
  return request;
}

export function useHomeCategories() {
  const language = useLanguage();
  const entry = cached(language);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<Language>();
  const [, update] = useState(0);
  useEffect(() => {
    if (entry && Date.now() - entry.savedAt < day) return;
    let active = true;
    refresh(language).then(
      () => {
        if (active) update((n) => n + 1);
      },
      () => {
        if (active) setFailure(language);
      },
    );
    return () => {
      active = false;
    };
  }, [entry, language, attempt]);
  return {
    data: entry?.data,
    error: !entry && failure === language,
    retry: () => {
      setFailure(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
