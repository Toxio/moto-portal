import type { FieldIssue } from '@/components/ui/fieldValidation';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const requiredMessages: Record<string, string> = {
  title: 'Введите название объявления.',
  description: 'Введите описание объявления.',
  model: 'Укажите модель.',
  brand: 'Выберите марку.',
  gearKind: 'Выберите вид экипировки.',
  partId: 'Выберите деталь.',
  price: 'Укажите цену.',
  mileageKm: 'Укажите пробег.',
  year: 'Укажите год выпуска.',
  city: 'Укажите город.',
  phone: 'Укажите номер телефона для связи в мессенджерах.',
};

function issueFor(control: Control): FieldIssue | undefined {
  const { validity, name, value } = control;
  if (validity.badInput) return { message: 'Введите число.' };
  if (validity.valueMissing || (control.required && !value.trim()))
    return { message: requiredMessages[name] ?? 'Заполните это поле.' };
  if (validity.typeMismatch && control.type === 'email')
    return { message: 'Введите корректный email.' };
  if (validity.patternMismatch && control.type === 'tel')
    return { message: 'Введите номер телефона с кодом страны или города.' };
  if (control instanceof HTMLInputElement) {
    if (validity.rangeUnderflow) return { message: 'Минимальное значение —', detail: control.min };
    if (validity.rangeOverflow) return { message: 'Максимальное значение —', detail: control.max };
    if (validity.stepMismatch)
      return {
        message: name === 'price' ? 'Укажите цену с точностью до сотых.' : 'Введите целое число.',
      };
  }
  if (!validity.valid) return { message: 'Проверьте значение поля.' };
}

export function validateDraftForm(form: HTMLFormElement) {
  const issues: Record<string, FieldIssue> = {};
  let first: Control | undefined;
  for (const control of form.elements) {
    if (!(
      control instanceof HTMLInputElement ||
      control instanceof HTMLTextAreaElement ||
      control instanceof HTMLSelectElement
    ))
      continue;
    if (!control.name || !control.willValidate) continue;
    const issue = issueFor(control);
    if (issue) {
      issues[control.name] = issue;
      first ??= control;
    }
  }
  return { issues, first };
}
