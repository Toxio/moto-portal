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

export function listingPrice(item: {
  price?: number;
  currency?: string;
  dealMode?: string;
  negotiable?: boolean;
  motorcycle?: { negotiable?: boolean };
}): string {
  if (item.dealMode === 'exchange') return t('Обмен');
  if (item.dealMode === 'free') return t('Бесплатно');
  if (item.price === undefined || !item.currency) return '';
  const negotiable = item.motorcycle?.negotiable ?? item.negotiable;
  return formatPrice(item.price, item.currency) + (negotiable ? ' · Торг' : '');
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
