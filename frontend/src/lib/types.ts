import { t } from '@/lib/language';
export type BikeCategory =
  'sport' | 'chopper' | 'touring' | 'cruiser' | 'enduro' | 'retro' | 'gear' | 'parts';

export interface ForumCategory {
  id: string;
  name: string;
  description: string;
  icon: string;
  threadCount: number;
}

export interface ForumThread {
  id: string;
  categoryId: string;
  title: string;
  author: string;
  createdAt: string;
  replyCount: number;
  likes: number;
  isPinned: boolean;
  preview: string;
}

export interface ForumPost {
  id: string;
  threadId: string;
  author: string;
  content: string;
  createdAt: string;
  likes: number;
  mediaUrl?: string;
}

export interface BikerOnMap {
  id: string;
  nickname: string;
  bikeType: string;
  bikeIcon: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
  kmToday: number;
  isOnline: boolean;
}

export type EventSource = 'olx' | 'autoria' | 'motofan' | 'facebook' | 'google' | 'manual';

export interface MotoEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  endDate?: string;
  location: string;
  city: string;
  source: EventSource;
  imageUrl: string;
  isPast: boolean;
  gallery?: string[];
}

export type JournalBikeType = 'sport' | 'chopper' | 'touring' | 'cruiser' | 'enduro' | 'retro';

export interface JournalModel {
  id: string;
  brand: string;
  model: string;
  type: JournalBikeType;
  year: number;
  engineVolume: number;
  power: number;
  country: string;
  description: string;
  imageUrl: string;
  specs: Record<string, string>;
}

export interface JournalVideo {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  views: number;
  description: string;
  featured?: boolean;
}

export interface BikePart {
  id: string;
  name: string;
  description: string;
}

export interface SearchResult {
  id: string;
  type: 'listing' | 'event' | 'journal' | 'forum';
  title: string;
  subtitle: string;
  url: string;
}

export const BIKE_CATEGORIES: { id: BikeCategory; label: string }[] = [
  { id: 'sport', label: 'Спортбайки' },
  { id: 'chopper', label: t('Чопперы') },
  { id: 'touring', label: t('Туристы') },
  { id: 'cruiser', label: t('Круизеры') },
  { id: 'enduro', label: t('Эндуро / Кросс') },
  { id: 'retro', label: 'Ретро' },
  { id: 'gear', label: t('Экипировка') },
  { id: 'parts', label: t('Детали') },
];

export const NAV_ITEMS = [
  { to: '/', label: t('Главная') },
  { to: '/listings', label: t('Объявления') },
  { to: '/map', label: t('Карта') },
  { to: '/events', label: t('События') },
  { to: '/journal', label: 'Журнал' },
] as const;

export const DISABLED_NAV_ITEMS = [{ to: '/forum', label: 'Форум' }] as const;

export const REGIONS = [
  'Киев и область',
  'Львов и область',
  'Одесса и область',
  'Другой регион',
  'Все регионы',
];
