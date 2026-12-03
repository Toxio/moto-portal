import { t } from '@/lib/language';
import dictionary from '@/generated/gear-kinds.json';
import type { DraftFields } from './listingDraft';
export const seasonLabels = {
  'all-season': t('Всесезонная'),
  winter: t('Зимняя'),
  summer: t('Летняя'),
};
export const genderLabels = { unisex: t('Унисекс'), men: t('Мужской'), women: t('Женский') };
export type GearKind = NonNullable<DraftFields['gearKind']>;
export type GearSize = NonNullable<DraftFields['gearSizes']>[number];
export type Subtype = NonNullable<DraftFields['gearSubtype']>;
type KindOptions = {
  label: string;
  subtypeLabel: string;
  subtypes: Partial<Record<Subtype, string>>;
  sizes: string[];
  season: boolean;
};
export const gearKinds: Record<GearKind, KindOptions> = Object.fromEntries(
  Object.entries(dictionary).map(([key, kind]) => [
    key,
    {
      ...kind,
      label: t(kind.label),
      subtypeLabel: t(kind.subtypeLabel),
      subtypes: Object.fromEntries(
        Object.entries(kind.subtypes).map(([id, label]) => [id, t(label)]),
      ),
    },
  ]),
) as Record<GearKind, KindOptions>;
export const kindValues = Object.keys(gearKinds) as GearKind[];
export function kindFrom(value: string | null) {
  return kindValues.find((kind) => kind === value);
}
export const sizeLabel = (size: string) => (size === 'one-size' ? t('Универсальный') : size);
export function sizesFor(kind: GearKind | undefined) {
  return (kind ? gearKinds[kind].sizes : gearKinds.jacket.sizes) as GearSize[];
}
