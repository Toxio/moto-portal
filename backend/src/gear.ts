import type { Prisma } from '@prisma/client';
const clothingSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'];
const bootSizes = Array.from({ length: 47 }, (_, i) => String(28 + i / 2));
const ridingStyles = {
  road: 'Дорожные',
  touring: 'Туристические',
  sport: 'Спортивные',
  offroad: 'Кросс и эндуро',
};
type Kind = {
  label: string;
  subtypeLabel: string;
  subtypes: Record<string, string>;
  sizes: string[];
  season: boolean;
};
export const gearKinds: Record<string, Kind> = {
  helmet: {
    label: 'Шлем',
    subtypeLabel: 'Тип шлема',
    subtypes: {
      full: 'Интеграл',
      modular: 'Модуляр',
      open: 'Открытый',
      cross: 'Кроссовый',
      adventure: 'Турэндуро',
    },
    sizes: clothingSizes,
    season: false,
  },
  boots: {
    label: 'Мотоботы',
    subtypeLabel: 'Тип мотобот',
    subtypes: { ...ridingStyles, sneakers: 'Мотокеды' },
    sizes: bootSizes,
    season: true,
  },
  protection: {
    label: 'Защита тела',
    subtypeLabel: 'Вид защиты',
    subtypes: {
      insert: 'Защитные вставки',
      back: 'Защита спины',
      torso: 'Защита туловища',
      neck: 'Защита шеи',
      shorts: 'Защитные шорты',
      knee: 'Наколенники',
      elbow: 'Налокотники',
    },
    sizes: [...clothingSizes, 'one-size'],
    season: false,
  },
  jacket: {
    label: 'Мотокуртка',
    subtypeLabel: 'Тип куртки',
    subtypes: { road: 'Дорожная', touring: 'Туристическая', sport: 'Спортивная', mesh: 'Сетчатая' },
    sizes: clothingSizes,
    season: true,
  },
  pants: {
    label: 'Мотоштаны',
    subtypeLabel: 'Тип мотоштанов',
    subtypes: { ...ridingStyles, jeans: 'Мотоджинсы' },
    sizes: clothingSizes,
    season: true,
  },
  gloves: {
    label: 'Мотоперчатки',
    subtypeLabel: 'Тип перчаток',
    subtypes: { short: 'Короткие', long: 'С крагой', cross: 'Кроссовые' },
    sizes: clothingSizes,
    season: true,
  },
  suit: {
    label: 'Мотокомбинезон',
    subtypeLabel: 'Тип комбинезона',
    subtypes: { one: 'Цельный', two: 'Раздельный' },
    sizes: clothingSizes,
    season: true,
  },
  other: {
    label: 'Другая экипировка',
    subtypeLabel: '',
    subtypes: {},
    sizes: [...clothingSizes, 'one-size'],
    season: true,
  },
};
const choice = (values: string[]) => ({ type: 'string', enum: values });
export const gearSeason = { type: 'string', enum: ['all-season', 'winter', 'summer'] } as const;
export const gearMaterial = { type: 'string', minLength: 1, maxLength: 120 } as const;
export const gearSizes = {
  type: 'array',
  uniqueItems: true,
  items: choice([...clothingSizes, ...bootSizes, 'one-size']),
};
export const gearProperties = {
  gearKind: choice(Object.keys(gearKinds)),
  gearGender: choice(['unisex', 'men', 'women']),
  gearSubtype: choice([
    ...new Set(Object.values(gearKinds).flatMap((k) => Object.keys(k.subtypes))),
  ]),
  gearSeason,
  gearMaterial,
  gearSizes,
};
export type GearFields = {
  gearKind?: string | null;
  gearSubtype?: string | null;
  gearGender?: string | null;
  gearSeason?: (typeof gearSeason.enum)[number] | null;
  gearMaterial?: string | null;
  gearSizes?: string[];
};

// Only dependent fields reset when an existing draft or listing changes kind.
export async function gearChanges(
  tx: Prisma.TransactionClient,
  previousKind: string | null | undefined,
  patch: GearFields,
  invalid: (key: string, message: string) => never,
): Promise<GearFields> {
  const kind = patch.gearKind === undefined ? previousKind : patch.gearKind;
  const choices = kind ? gearKinds[kind] : undefined;
  const reset = patch.gearKind !== undefined && kind !== (previousKind ?? null);
  if (patch.gearSubtype && (!choices || !Object.hasOwn(choices.subtypes, patch.gearSubtype)))
    invalid('gearSubtype', 'Выберите подтип для этого вида экипировки.');
  if (
    patch.gearMaterial &&
    !(await tx.gearMaterial.findFirst({
      where: { id: patch.gearMaterial, ...(kind && { kinds: { has: kind } }) },
      select: { id: true },
    }))
  )
    invalid('gearMaterial', 'Проверьте материал экипировки.');
  if (patch.gearSizes?.some((size) => !(choices?.sizes ?? clothingSizes).includes(size)))
    invalid('gearSizes', 'Проверьте размеры для этого вида экипировки.');
  if (patch.gearSeason && choices?.season === false)
    invalid('gearSeason', 'Сезон недоступен для этого вида экипировки.');
  return reset
    ? { gearSubtype: null, gearSeason: null, gearMaterial: null, gearSizes: [], ...patch }
    : patch;
}
