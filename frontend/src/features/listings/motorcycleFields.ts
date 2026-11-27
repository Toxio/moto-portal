import type { DraftFields } from './listingDraft';
export const groups = {
  deal: ['Сделка', 'Продажа', 'Обмен'],
  transmission: ['Коробка передач', 'Механика', 'Автомат'],
  customs: ['Растаможен', 'Да', 'Нет'],
  drive: ['Привод', 'Кардан', 'Ремень', 'Цепь'],
  terms: [
    'Условия продажи',
    'Обычная продажа',
    'Trade-in',
    'Кредит',
    'Возможна аренда',
    'Лизинг',
    'Возможен обмен',
    'Рассрочка',
  ],
  technical: [
    'Техническое состояние',
    'На ходу',
    'Сервисная книжка',
    'Без аварий',
    'Требует ремонта',
    'Заводская краска',
    'После ДТП',
    'Гаражное хранение',
    'Не на ходу',
    'Первый владелец',
  ],
  safety: ['Безопасность', 'ABS', 'Крашпеды', 'Ветровое стекло'],
  comfort: ['Комфорт', 'Бортовой компьютер', 'Подогрев руля', 'Запуск кнопкой', 'GPS-навигация'],
} as const;
export const multiple = new Set<string>(['terms', 'technical', 'safety', 'comfort']);

export function readDetails(form: FormData, previous: DraftFields['motorcycle']) {
  const data: Record<string, string | number | boolean | string[]> = { ...previous };
  for (const key of Object.keys(groups)) {
    if (!form.has('group.' + key)) continue;
    delete data[key];
    const values = form.getAll('moto.' + key).map(String);
    if (values.length) data[key] = multiple.has(key) ? values : values[0];
  }
  for (const key of ['engine', 'contact', 'phone', 'email']) {
    if (!form.has('moto.' + key)) continue;
    delete data[key];
    const value = String(form.get('moto.' + key) ?? '').trim();
    if (value) data[key] = key === 'engine' ? Number(value) : value;
  }
  if (form.has('group.deal')) data.negotiable = form.has('moto.negotiable');
  return data as DraftFields['motorcycle'];
}
