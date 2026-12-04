export const phoneSchema = { type: 'string', maxLength: 32, nullable: true } as const;

export function contactPhone(value: unknown, invalid: (field: string, message: string) => never) {
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value === 'string' && value.length <= 32) {
    const number = value.trim().replace(/[ ()-]/g, '');
    if (/^\+?\d{7,15}$/.test(number)) return number;
  }
  return invalid('phone', 'Введите номер телефона с кодом страны или города.');
}
