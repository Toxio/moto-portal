import dictionary from '@/generated/gear-kinds.json';
import type { DraftFields } from './listingDraft';
export const seasonLabels = { 'all-season': 'Всесезонная', winter: 'Зимняя', summer: 'Летняя' };
export const materialLabels = {
  'faux-leather': 'Искусственная кожа',
  microfiber: 'Микрофибра',
  'microfiber-tpu': 'Микрофибра и TPU',
  suede: 'Замша',
  tpu: 'Термополиуретан (TPU)',
  rubber: 'Резина',
  neoprene: 'Неопрен',
  gel: 'Ударопоглощающий гель',
  mesh: 'Сетчатый текстиль',
  polyamide: 'Полиамид / нейлон',
  polyester: 'Полиэстер',
  aramid: 'Арамид',
  denim: 'Деним',
  metal: 'Металл',
  silicone: 'Силикон',
  polycarbonate: 'Поликарбонат',
  abs: 'ABS-пластик',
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

// Each manufacturer has one entry and may cover several types of equipment.
export const gearBrands: Record<string, GearKind[]> = {
  AGV: ['helmet'],
  Airoh: ['helmet'],
  Arai: ['helmet'],
  Bell: ['helmet'],
  Caberg: ['helmet'],
  HJC: ['helmet'],
  Nolan: ['helmet'],
  Schuberth: ['helmet'],
  Shark: ['helmet'],
  Shoei: ['helmet'],
  'Scorpion EXO': ['helmet'],
  LS2: ['helmet', 'boots', 'jacket', 'pants', 'gloves'],
  Daytona: ['boots'],
  Forma: ['boots'],
  Gaerne: ['boots'],
  Sidi: ['boots'],
  TCX: ['boots'],
  XPD: ['boots'],
  Alpinestars: ['helmet', 'boots', 'protection', 'jacket', 'pants', 'suit', 'gloves', 'other'],
  Dainese: ['boots', 'protection', 'jacket', 'pants', 'suit', 'gloves', 'other'],
  'REV’IT!': ['boots', 'protection', 'jacket', 'pants', 'suit', 'gloves', 'other'],
  Richa: ['boots', 'jacket', 'pants', 'gloves', 'suit'],
  Spidi: ['protection', 'jacket', 'pants', 'suit', 'gloves'],
  Leatt: ['helmet', 'protection', 'boots', 'pants', 'jacket', 'gloves', 'other'],
  EVS: ['protection'],
  Forcefield: ['protection'],
  Held: ['boots', 'jacket', 'pants', 'gloves', 'suit', 'protection'],
  Klim: ['helmet', 'boots', 'jacket', 'pants', 'gloves', 'other'],
  Five: ['gloves'],
  Knox: ['protection', 'gloves', 'jacket', 'pants'],
  'Pando Moto': ['pants', 'jacket', 'protection'],
  Oxford: ['boots', 'jacket', 'pants', 'gloves', 'other'],
  Acerbis: ['helmet', 'boots', 'protection', 'gloves', 'other'],
};
