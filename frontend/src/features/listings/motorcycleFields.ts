import type { DraftFields } from './listingDraft';
export const groups = {
  transmission: ['Коробка передач', 'Механика', 'Автомат'],
  customs: ['Растаможен', 'Да', 'Нет'],
  drive: ['Привод', 'Кардан', 'Ремень', 'Цепь'],
  terms: [
    'Условия продажи',
    'Обычная продажа',
    'Возможен обмен',
    'Trade-in',
    'Кредит',
    'Возможна аренда',
    'Лизинг',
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
  delete data.deal;
  if (form.has('phone')) {
    delete data.phone;
    delete data.contact;
    delete data.email;
  }
  for (const key of Object.keys(groups)) {
    if (!form.has('group.' + key)) continue;
    delete data[key];
    const values = form.getAll('moto.' + key).map(String);
    if (values.length || key === 'terms') data[key] = multiple.has(key) ? values : values[0];
  }
  if (form.has('moto.engine')) {
    const engine = String(form.get('moto.engine') ?? '').trim();
    if (engine) data.engine = Number(engine);
    else delete data.engine;
  }
  if (form.has('group.terms')) data.negotiable = form.has('moto.negotiable');
  return data as DraftFields['motorcycle'];
}
