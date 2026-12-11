export const motorcycleIcons = {
  enduro: 'Эндуро',
  sport: 'Спорт',
  motocross: 'Кросс',
  street: 'Стрит',
  chopper: 'Чоппер',
  touring: 'Турист',
} as const;

export const legacyIcons = {
  '🏍️': 'Мотоцикл',
  '🏁': 'Финишный флаг',
  '🌍': 'Глобус',
  '⚙️': 'Шестерня',
  '🏔️': 'Горы',
  '🕰️': 'Часы',
} as const;

export const adminBikeIcon = 'night-marshal';

export function bikeIconImage(icon: string) {
  return icon === adminBikeIcon || Object.hasOwn(motorcycleIcons, icon)
    ? '/bike-icons/' + icon + '.svg'
    : undefined;
}
