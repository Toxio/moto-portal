import dictionary from '@/generated/gear-kinds.json';
import type { DraftFields } from './listingDraft';
export const seasonLabels = { 'all-season': 'Всесезонная', winter: 'Зимняя', summer: 'Летняя' };
export const materialLabels = {
  'faux-leather': 'Искусственная кожа',
  thermoplastic: 'Термопласт',
  fiberglass: 'Стеклопластик',
  composite: 'Композит',
  carbon: 'Карбон',
  plastic: 'Пластик',
  foam: 'Пена',
  leather: 'Натуральная кожа',
  textile: 'Текстиль',
  combined: 'Комбинированный',
  'textile-leather': 'Текстиль и кожа',
};

export const genderLabels = { unisex: 'Унисекс', men: 'Мужской', women: 'Женский' };
export type GearKind = NonNullable<DraftFields['gearKind']>;
export type GearSize = NonNullable<DraftFields['gearSizes']>[number];
export type Subtype = NonNullable<DraftFields['gearSubtype']>;
type KindOptions = {
  label: string;
  subtypeLabel: string;
  subtypes: Partial<Record<Subtype, string>>;
  sizes: string[];
  materials: string[];
  season: boolean;
};
export const gearKinds: Record<GearKind, KindOptions> = dictionary;
export const kindValues = Object.keys(gearKinds) as GearKind[];
export function kindFrom(value: string | null) {
  return kindValues.find((kind) => kind === value);
}
export const sizeLabel = (size: string) => (size === 'one-size' ? 'Универсальный' : size);
export function sizesFor(kind: GearKind | undefined) {
  return (kind ? gearKinds[kind].sizes : gearKinds.jacket.sizes) as GearSize[];
}
