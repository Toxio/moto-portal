export const bikeIcons = [
  '🏍️',
  '🏁',
  '🌍',
  '⚙️',
  '🏔️',
  '🕰️',
  'enduro',
  'sport',
  'motocross',
  'street',
  'chopper',
  'touring',
] as const;

export const adminBikeIcon = 'night-marshal';
export const profileBikeIcons = [...bikeIcons, adminBikeIcon] as const;

export const mapRegions = [
  'Киев и область',
  'Львов и область',
  'Одесса и область',
  'Другой регион',
];

export const avatarUrl = (revision: string) => '/api/v1/avatars/' + revision;
