import { formatMileage, listingPrice } from '@/lib/utils';
import type { DraftFields } from './listingDraft';

export type Question = 'type' | 'specifics' | 'description' | 'sale';
export type Step = Question | 'photos' | 'preview';

export const TYPES = { motorcycle: 'Мотоцикл', part: 'Запчасть', gear: 'Экипировка' } as const;
const CONDITIONS = { used: 'Б/у', new: 'Новое', 'for-parts': 'На запчасти' } as const;
export const conditionOptions = Object.entries(CONDITIONS).map(([value, label]) => ({
  value,
  label,
}));

export function draftQuestions(fields: DraftFields): Question[] {
  return fields.type === 'gear' || !fields.type
    ? ['type', 'description', 'sale']
    : ['type', 'specifics', 'description', 'sale'];
}

export function promptFor(step: Step, fields: DraftFields): string {
  switch (step) {
    case 'type':
      return 'Что вы продаёте?';
    case 'specifics':
      return fields.type === 'part' ? 'Какую деталь вы продаёте?' : 'Какой у вас мотоцикл?';
    case 'description':
      return 'Как покупателю узнать ваш товар?';
    case 'sale':
      return 'В каком он состоянии, сколько стоит и где его посмотреть?';
    case 'photos':
      return 'Какие фотографии показать покупателям?';
    case 'preview':
      return 'Всё готово к публикации?';
  }
}

export function answerFor(
  step: Question,
  f: DraftFields,
  partName?: string,
  categoryLabel?: string,
): string | undefined {
  switch (step) {
    case 'type':
      return f.type && TYPES[f.type];
    case 'specifics':
      return f.type === 'part'
        ? f.partId &&
            [
              partName || f.partId,
              f.brand,
              f.partKind === 'original'
                ? 'Оригинал'
                : f.partKind === 'aftermarket'
                  ? 'Аналог'
                  : undefined,
            ]
              .filter(Boolean)
              .join(' · ')
        : f.brand && f.model && f.year && f.mileageKm != null
          ? [f.brand, f.model, f.year, formatMileage(f.mileageKm), categoryLabel]
              .filter(Boolean)
              .join(' · ')
          : undefined;
    case 'description':
      return f.title && f.description ? f.title + ' — ' + f.description : undefined;
    case 'sale':
      return listingPrice(f) && (f.city || f.type === 'motorcycle') && f.condition
        ? [listingPrice(f), CONDITIONS[f.condition], f.city].join(' · ')
        : undefined;
  }
}
