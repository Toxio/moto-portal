import { t, locale } from '@/lib/language';
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function formatPrice(price: number, currency: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);
}

type ListingTerms = {
  dealMode?: string;
  negotiable?: boolean;
  motorcycle?: { negotiable?: boolean };
};

export function allowsExchange(item: {
  source?: string;
  motorcycle?: { terms?: readonly string[] } | null;
}) {
  return (
    (!item.source || item.source === 'manual') &&
    item.motorcycle?.terms?.includes('Возможен обмен') === true
  );
}

export function allowsNegotiation(item: ListingTerms) {
  return (
    item.dealMode !== 'exchange' &&
    item.dealMode !== 'free' &&
    (item.motorcycle?.negotiable ?? item.negotiable ?? false)
  );
}

export function listingPrice(item: ListingTerms & { price?: number; currency?: string }): string {
  if (item.dealMode === 'exchange') return t('Обмен');
  if (item.dealMode === 'free') return t('Бесплатно');
  if (item.price === undefined || !item.currency) return '';
  return formatPrice(item.price, item.currency) + (allowsNegotiation(item) ? ' · Торг' : '');
}

export function formatMileage(km: number): string {
  return km.toLocaleString(locale) + ' км';
}

export function formatDate(date: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(date));
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function setToStorage<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}
