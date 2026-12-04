export const phoneSchema = { type: 'string', maxLength: 32, nullable: true } as const;

export function contactPhone(value: unknown, invalid: (field: string, message: string) => never) {
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value === 'string' && value.length <= 32) {
    const number = value.trim().replace(/[ ()-]/g, '');
    if (/^\+?\d{7,15}$/.test(number)) return number;
  }
  return invalid('phone', 'Введите номер телефона с кодом страны или города.');
}

export function viberChatUrl(phone: string | null) {
  if (!phone) return undefined;
  const number = phone.replace(/[ ()-]/g, '');
  // Ukrainian domestic numbers in imported posts use a leading trunk zero.
  const international = /^0[1-9]\d{8}$/.test(number)
    ? '+38' + number
    : number.replace(/^00/, '+').replace(/^([1-9]\d{9,14})$/, '+$1');
  if (!/^\+[1-9]\d{6,14}$/.test(international)) return undefined;
  return 'viber://chat?number=' + encodeURIComponent(international);
}
