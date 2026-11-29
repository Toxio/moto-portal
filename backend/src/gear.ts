const clothingSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'];
const bootSizes = Array.from({ length: 47 }, (_, i) => String(28 + i / 2));
const fabrics = ['faux-leather', 'leather', 'textile', 'combined', 'textile-leather'];
const woven = [...fabrics, 'mesh', 'polyamide', 'polyester', 'aramid'];
const shell = ['thermoplastic', 'polycarbonate', 'abs', 'fiberglass', 'composite', 'carbon'];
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
  materials: string[];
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
    materials: shell,
    season: false,
  },
  boots: {
    label: 'Мотоботы',
    subtypeLabel: 'Тип мотобот',
    subtypes: { ...ridingStyles, sneakers: 'Мотокеды' },
    sizes: bootSizes,
    materials: [...fabrics, 'microfiber', 'suede', 'plastic', 'tpu', 'rubber', 'microfiber-tpu'],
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
    materials: [
      'plastic',
      'foam',
      'combined',
      'textile',
      'gel',
      'tpu',
      'composite',
      'carbon',
      'neoprene',
    ],
    season: false,
  },
  jacket: {
    label: 'Мотокуртка',
    subtypeLabel: 'Тип куртки',
    subtypes: { road: 'Дорожная', touring: 'Туристическая', sport: 'Спортивная', mesh: 'Сетчатая' },
    sizes: clothingSizes,
    materials: woven,
    season: true,
  },
  pants: {
    label: 'Мотоштаны',
    subtypeLabel: 'Тип мотоштанов',
    subtypes: { ...ridingStyles, jeans: 'Мотоджинсы' },
    sizes: clothingSizes,
    materials: [...woven, 'denim'],
    season: true,
  },
  gloves: {
    label: 'Мотоперчатки',
    subtypeLabel: 'Тип перчаток',
    subtypes: { short: 'Короткие', long: 'С крагой', cross: 'Кроссовые' },
    sizes: clothingSizes,
    materials: [...woven, 'microfiber', 'neoprene', 'tpu'],
    season: true,
  },
  suit: {
    label: 'Мотокомбинезон',
    subtypeLabel: 'Тип комбинезона',
    subtypes: { one: 'Цельный', two: 'Раздельный' },
    sizes: clothingSizes,
    materials: woven,
    season: true,
  },
  other: {
    label: 'Другая экипировка',
    subtypeLabel: '',
    subtypes: {},
    sizes: [...clothingSizes, 'one-size'],
    materials: [
      ...woven,
      'plastic',
      'tpu',
      'rubber',
      'neoprene',
      'foam',
      'gel',
      'microfiber',
      'metal',
      'silicone',
      'carbon',
      'composite',
    ],
    season: true,
  },
};
const choice = (values: string[]) => ({ type: 'string', enum: values });
export const gearSeason = { type: 'string', enum: ['all-season', 'winter', 'summer'] } as const;
export const gearMaterial = choice([
  ...new Set(Object.values(gearKinds).flatMap((k) => k.materials)),
]);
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
export function gearChanges(
  previousKind: string | null | undefined,
  patch: GearFields,
  invalid: (key: string, message: string) => never,
): GearFields {
  const kind = patch.gearKind === undefined ? previousKind : patch.gearKind;
  const choices = kind ? gearKinds[kind] : undefined;
  const reset = patch.gearKind !== undefined && kind !== (previousKind ?? null);
  if (patch.gearSubtype && (!choices || !Object.hasOwn(choices.subtypes, patch.gearSubtype)))
    invalid('gearSubtype', 'Выберите подтип для этого вида экипировки.');
  if (patch.gearMaterial && !(choices?.materials ?? fabrics).includes(patch.gearMaterial))
    invalid('gearMaterial', 'Проверьте материал экипировки.');
  if (patch.gearSizes?.some((size) => !(choices?.sizes ?? clothingSizes).includes(size)))
    invalid('gearSizes', 'Проверьте размеры для этого вида экипировки.');
  if (patch.gearSeason && choices?.season === false)
    invalid('gearSeason', 'Сезон недоступен для этого вида экипировки.');
  return reset
    ? { gearSubtype: null, gearSeason: null, gearMaterial: null, gearSizes: [], ...patch }
    : patch;
}
