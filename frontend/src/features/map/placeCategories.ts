import type { ResponseBody } from '@/lib/api';
import { t } from '@/lib/language';

export type Place = ResponseBody<'/api/v1/map/places'>['items'][number];
export type PlaceKind = Place['kind'];
export const categories = {
  workshop: { label: 'Мастерская', icon: '🔧', color: 'bg-blue-800' },
  shop: { label: 'Магазин', icon: '🛍️', color: 'bg-purple-800' },
  meetup: { label: 'Место встречи', icon: '🏁', color: 'bg-emerald-800' },
};
export const placeOptions = () =>
  Object.entries(categories).map(([value, { label }]) => ({ value, label: t(label) }));
