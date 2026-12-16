import { motorcycleSearchNames } from './motorcycle-search-names.js';
import type { ListingFilters } from './catalog.js';

export type DialogFilters = Pick<
  ListingFilters,
  | 'q'
  | 'type'
  | 'currency'
  | 'minPrice'
  | 'maxPrice'
  | 'maxMileageKm'
  | 'brand'
  | 'city'
  | 'condition'
>;
const filterLabels = {
  q: 'ключевые слова',
  type: 'тип товара',
  minPrice: 'цену от',
  maxPrice: 'цену до',
  maxMileageKm: 'пробег до',
  brand: 'марку',
  city: 'город',
  condition: 'состояние',
} satisfies Record<Exclude<keyof DialogFilters, 'currency'>, string>;
type Bounds = { min?: number; max?: number };
export class SearchInputError extends Error {}
const mileageHint = 'Укажите максимальный пробег в километрах, например «до 25 000 км».';

const hasBudget = (filters: DialogFilters) =>
  filters.minPrice !== undefined || filters.maxPrice !== undefined;
export function normalizeCriteria(criteria: DialogFilters) {
  // Sessions created before mileage search can hold a pending budget or a standalone currency.
  if (hasBudget(criteria)) criteria.currency ??= 'UAH';
  else delete criteria.currency;
  return criteria;
}

const mileagePresets = [
  { label: 'До 10 000 км', action: 'mileage:10000', max: 10000 },
  { label: 'До 30 000 км', action: 'mileage:30000', max: 30000 },
  { label: 'До 50 000 км', action: 'mileage:50000', max: 50000 },
];

const kinds = [
  {
    value: 'motorcycle',
    label: 'Мотоциклы',
    words: ['мотоцикл', 'мотоциклы', 'мотоцикли', 'мотоциклов'],
  },
  {
    value: 'part',
    label: 'Запчасти',
    words: ['запчасть', 'запчасти', 'запчастина', 'запчастини', 'детали', 'деталі'],
  },
  {
    value: 'gear',
    label: 'Экипировка',
    words: ['экипировка', 'экипировку', 'екіпірування', 'спорядження'],
  },
] as const;
const conditions = [
  {
    value: 'used',
    label: 'Б/у',
    words: ['б/у', 'б.у.', 'бу', 'вживаний', 'вживані', 'подержанный', 'подержанные'],
  },
  { value: 'new', label: 'Новое', words: ['новое', 'новые', 'новый', 'новий', 'нові', 'нове'] },
  { value: 'for-parts', label: 'На запчасти', words: ['на запчасти', 'на запчастини'] },
] as const;
const currencies = [
  { value: 'EUR', words: ['eur', 'евро', 'євро', '€'] },
  { value: 'USD', words: ['usd', 'доллары', 'долларов', 'доллар', 'долар', 'доларів', '$'] },
  { value: 'UAH', words: ['uah', 'грн', 'гривен', 'гривень', 'гривна', 'гривня', '₴'] },
] as const;

const welcome = 'Что ищете? Например, «Honda с пробегом до 25 000 км».';

export function responseOptions(criteria: DialogFilters, hasItems: boolean) {
  const { currency, ...filters } = criteria;
  const active = Object.keys(filters) as (keyof typeof filterLabels)[];
  const types = kinds.map((k) => ({ label: k.label, action: 'type:' + k.value }));
  if (!active.length) return { prompt: welcome, suggestions: types };
  const budget = currency ? ' Цена указана в ' + currency + '.' : '';
  if (!hasItems)
    return {
      prompt: 'Объявлений с такими параметрами пока нет.' + budget + ' Какое условие снять?',
      suggestions: active.map((key) => ({
        label: 'Убрать ' + filterLabels[key],
        action: 'remove:' + key,
      })),
    };
  const moto = !filters.type || filters.type === 'motorcycle';
  return {
    prompt:
      'Вот подходящие объявления.' +
      budget +
      (moto
        ? ' Можно уточнить пробег, состояние или город.'
        : ' Можно уточнить состояние или город.'),
    suggestions: [
      ...(moto && filters.maxMileageKm === undefined
        ? mileagePresets.map(({ label, action }) => ({ label, action }))
        : []),
      ...(!filters.type ? types : []),
      ...(!filters.condition
        ? conditions.map((c) => ({ label: c.label, action: 'condition:' + c.value }))
        : []),
    ],
  };
}

function setBounds(
  filters: DialogFilters,
  bounds: Bounds,
  metric: 'mileage' | 'price',
  currency?: DialogFilters['currency'],
) {
  if (metric === 'mileage') {
    if (filters.type && filters.type !== 'motorcycle')
      throw new SearchInputError('Пробег применим к мотоциклам. Сначала смените тип товара.');
    if (bounds.min !== undefined || bounds.max === undefined)
      throw new SearchInputError(mileageHint);
    if (!Number.isInteger(bounds.max) || bounds.max > 9999999)
      throw new SearchInputError('Укажите целый пробег от 0 до 9 999 999 км.');
    filters.type = 'motorcycle';
    filters.maxMileageKm = bounds.max;
    return;
  }
  filters.currency = currency ?? filters.currency ?? 'UAH';
  if (bounds.min !== undefined) filters.minPrice = bounds.min;
  if (bounds.max !== undefined) filters.maxPrice = bounds.max;
  if (
    filters.minPrice !== undefined &&
    filters.maxPrice !== undefined &&
    filters.minPrice > filters.maxPrice
  )
    throw new SearchInputError('Цена «от» должна быть меньше или равна цене «до».');
}

function changeType(filters: DialogFilters, type: DialogFilters['type']) {
  filters.type = type;
  if (type !== 'motorcycle') {
    delete filters.maxMileageKm;
  }
}

export function applyAction(previous: DialogFilters, action: string) {
  const filters = { ...previous };
  if (action === 'reset') return { filters: {}, label: 'Начать поиск заново' };
  const preset = mileagePresets.find((m) => m.action === action);
  if (preset) {
    setBounds(filters, { max: preset.max }, 'mileage');
    return { filters, label: preset.label };
  }
  const remove = action.startsWith('remove:') && action.slice(7);
  if (remove && Object.hasOwn(filterLabels, remove)) {
    const key = remove as keyof typeof filterLabels;
    delete filters[key];
    if (key === 'type') {
      delete filters.maxMileageKm;
    }
    return { filters: normalizeCriteria(filters), label: 'Убрать ' + filterLabels[key] };
  }
  const kind = kinds.find((k) => action === 'type:' + k.value);
  if (kind) {
    changeType(filters, kind.value);
    return { filters, label: kind.label };
  }
  const condition = conditions.find((c) => action === 'condition:' + c.value);
  if (condition) {
    filters.condition = condition.value;
    return { filters, label: condition.label };
  }
  throw new SearchInputError('Неизвестное уточнение.');
}

// Use Unicode letter boundaries so punctuation and hyphenated model names work in all three alphabets.
function wordPattern(word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp('(?<![\\p{L}])' + escaped + '(?![\\p{L}])', 'iu');
}
const cityNames: Record<string, string[]> = {
  киев: ['київ', 'києві', 'киеве'],
  львов: ['львів', 'львові', 'львове'],
  одесса: ['одеса', 'одесі', 'одессе'],
  харьков: ['харків', 'харкові', 'харькове'],
};

const numeric = String.raw`-?\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?`;
const scale = String.raw`(?:тысяч[аи]?|тисяч[аі]?|тыс|тис)\.?`;
const rangeNumber = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:(от|від|до)\s*)?(${numeric})\s*(${scale})?(?![\p{L}\p{N}])`,
  'giu',
);
const onlyNumber = new RegExp(String.raw`^\s*${numeric}\s*(?:${scale})?\s*$`, 'iu');

const mileageWords = [
  'пробег',
  'пробега',
  'пробегом',
  'пробіг',
  'пробігу',
  'пробігом',
  'кілометри',
  'кілометрів',
  'кілометраж',
  'километров',
  'километраж',
  'км',
  'km',
];
const priceWords = [
  'цена',
  'ценой',
  'ціна',
  'ціною',
  'стоимость',
  'вартість',
  'бюджет',
  'дешевле',
  'дешевше',
];
function takeWords(text: string, words: readonly string[]) {
  let rest = text;
  for (const word of words) rest = rest.replace(wordPattern(word), ' ');
  return { rest, found: rest !== text };
}

function quantities(filters: DialogFilters, text: string) {
  // Split independent price and mileage clauses before interpreting their numbers or units.
  const clauses = text.split(
    /(?<![\p{L}])(?=(?:пробег(?:ом)?|пробіг(?:ом)?|цена|ценой|ціна|ціною|стоимость|вартість|бюджет)\s+(?:(?:от|від|до)\s*)?\d)|;|,\s+|\s+(?:и|та)\s+/iu,
  );
  return clauses
    .map((clause) => {
      let rest = clause;
      const currencyMatches = currencies.filter((c) => {
        const found = takeWords(rest, c.words);
        rest = found.rest;
        return found.found;
      });
      if (currencyMatches.length > 1) throw new SearchInputError('Для цены выберите одну валюту.');
      const currency = currencyMatches[0]?.value;
      const mileage = takeWords(rest, mileageWords);
      const price = takeWords(mileage.rest, priceWords);
      if (mileage.found && (price.found || currency))
        throw new SearchInputError('Разделите условия для пробега и цены.');
      const metric = mileage.found ? 'mileage' : price.found || currency ? 'price' : undefined;
      // A range cannot silently become its second bound when only maximum mileage is supported.
      if (
        (metric === 'mileage' || (!metric && /^\s*\d/u.test(price.rest))) &&
        /\d\s*[-–—]\s*\d/u.test(price.rest)
      )
        throw new SearchInputError(mileageHint);
      const bounds: Bounds = {};
      const bare = onlyNumber.test(price.rest);
      const directional = /(?<![\p{L}])(от|від|до)\s*-?\d/iu.test(price.rest);
      rest = price.rest.replace(
        rangeNumber,
        (match, direction: string | undefined, raw: string, thousand: string | undefined) => {
          if (!direction && !bare && (!metric || directional)) return match;
          const value = Number(raw.replace(/\s/g, '').replace(',', '.')) * (thousand ? 1000 : 1);
          if (value < 0 || value > 9999999999.99 || (!thousand && /[.,]\d{3}/.test(raw)))
            throw new SearchInputError('Укажите значение от нуля с точностью до сотых.');
          bounds[direction && direction.toLowerCase() !== 'до' ? 'min' : 'max'] =
            Math.round(value * 100) / 100;
          return ' ';
        },
      );
      if (bounds.min !== undefined || bounds.max !== undefined) {
        setBounds(filters, bounds, metric ?? 'mileage', currency);
      } else if (currency) {
        if (!hasBudget(filters))
          throw new SearchInputError('Укажите бюджет вместе с валютой, например «до 5000 EUR».');
        filters.currency = currency;
      } else if (metric === 'mileage') throw new SearchInputError(mileageHint);
      else if (metric === 'price')
        throw new SearchInputError('Укажите бюджет, например «цена до 85000».');
      return rest;
    })
    .join(' ');
}

export function applyText(
  previous: DialogFilters,
  input: string,
  brands: string[],
  cities: string[],
): DialogFilters {
  const filters = { ...previous };
  let remaining = input.trim();
  if (!remaining) throw new SearchInputError('Введите запрос.');
  function take(words: readonly string[]) {
    const result = takeWords(remaining, words);
    remaining = result.rest;
    return result.found;
  }
  for (const c of conditions) if (take(c.words)) filters.condition = c.value;
  for (const k of kinds) if (take(k.words)) changeType(filters, k.value);
  const brand = brands.sort((a, b) => b.length - a.length).find((b) => take(motorcycleSearchNames(b)));
  // Prefer the actual city entered by the user when listings exist under both spellings.
  const city =
    cities.find((c) => take([c])) ??
    cities.find((c) => {
      const name = c.toLowerCase();
      const aliases = Object.entries(cityNames).find(
        ([key, others]) => key === name || others.includes(name),
      );
      return aliases && take([aliases[0], ...aliases[1]]);
    });
  if (city) filters.city = city;

  remaining = quantities(filters, remaining);
  const words = remaining
    .split(/\s+/u)
    .map((w) => w.replace(/^[,;:!?]+|[,;:!?]+$/g, ''))
    .filter(
      (w) =>
        w &&
        !/^(?:в|у|по|на|из|з|с|із|за|город|місто|городе|покажи|покажите|покажіть|ищу|шукаю|найди|знайди|мне|мені|объявления|оголошення|купить|купити)$/iu.test(
          w,
        ),
    );
  // Parts and gear can mention a brand in their title without having a structured brand field.
  // Keep a full product name searchable, and use the brand facet for standalone refinements.
  if (brand) {
    if (words.length || filters.type === 'part' || filters.type === 'gear') {
      words.unshift(brand);
    } else {
      filters.brand = brand;
    }
  }
  if (words.length) {
    const query = [...new Set([...(filters.q?.split(' ') ?? []), ...words])].join(' ');
    if (query.length > 200)
      throw new SearchInputError('Уберите прежние ключевые слова перед новым запросом.');
    filters.q = query;
  }
  return filters;
}
