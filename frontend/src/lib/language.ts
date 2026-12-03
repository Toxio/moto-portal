import ukrainian from './uk.json';

export type Language = 'uk' | 'ru';
const key = 'la-moto-language';

function readLanguage(): Language {
  try {
    const override = new URLSearchParams(location.search).get('lang');
    if (override === 'ru' || override === 'uk') return override;
    return localStorage.getItem(key) === 'ru' ? 'ru' : 'uk';
  } catch {
    return 'uk';
  }
}

export let locale = readLanguage();
const listeners = new Set<() => void>();
export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const getLanguage = () => locale;

export function setLanguage(next: Language) {
  if (next === locale) return;
  const url = new URL(location.href);
  try {
    localStorage.setItem(key, next);
    url.searchParams.delete('lang');
  } catch {
    url.searchParams.set('lang', next);
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  locale = next;
  listeners.forEach((listener) => listener());
}

const translations: Record<string, string> = ukrainian;
export function t(source: string): string {
  if (locale === 'ru') return source;
  const content = source.trim();
  const key = content.replace(/\s+/g, ' ');
  return Object.hasOwn(translations, key)
    ? source.replace(content, () => translations[key])
    : source;
}
