import { t } from '@/lib/language';
export const motorcycleIcons = {
  enduro: t('Эндуро'),
  sport: 'Спорт',
  motocross: t('Кросс'),
  street: 'Стрит',
  chopper: t('Чоппер'),
  touring: 'Турист',
} as const;

export const legacyIcons = {
  '🏍️': 'Мотоцикл',
  '🏁': t('Финишный флаг'),
  '🌍': 'Глобус',
  '⚙️': 'Шестерня',
  '🏔️': t('Горы'),
  '🕰️': t('Часы'),
} as const;

export function bikeIconImage(icon: string) {
  return Object.hasOwn(motorcycleIcons, icon) ? '/bike-icons/' + icon + '.svg' : undefined;
}
