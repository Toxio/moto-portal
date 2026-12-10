export const phoneSchema = { type: 'string', maxLength: 32, nullable: true } as const;

export function contactPhone(value: unknown, invalid: (field: string, message: string) => never) {
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value === 'string' && value.length <= 32) {
    const number = value.trim().replace(/[ ()-]/g, '');
    if (/^\+?\d{7,15}$/.test(number)) return number;
  }
  return invalid('phone', 'Введите номер телефона с кодом страны или города.');
}

function internationalPhone(phone: string | null | undefined) {
  if (!phone) return undefined;
  const number = phone.replace(/[ ()-]/g, '');
  // Ukrainian domestic numbers in imported posts use a leading trunk zero.
  const international = /^0[1-9]\d{8}$/.test(number)
    ? '+38' + number
    : number.replace(/^00/, '+').replace(/^([1-9]\d{9,14})$/, '+$1');
  if (!/^\+[1-9]\d{6,14}$/.test(international)) return undefined;
  return international;
}

export function validateMessengerPhone(
  fields: { phone?: string | null; allowViber?: boolean; allowTelegram?: boolean },
  invalid: (field: string, message: string) => never,
) {
  if ((fields.allowViber || fields.allowTelegram) && !internationalPhone(fields.phone))
    invalid('phone', 'Укажите номер с кодом страны для связи в мессенджерах.');
}

export function viberChatUrl(phone: string | null) {
  const number = internationalPhone(phone);
  return number ? 'viber://chat?number=' + encodeURIComponent(number) : undefined;
}

export function telegramChatUrl(phone: string | null, contactName: string | null = null, description = '') {
  const username = contactName?.trim().match(/^@([a-z][a-z0-9_]{3,31})$/i)?.[1] ??
    description.match(/(?:^|[^\p{L}\p{N}_])(?:telegram|телеграм|тг|tg)[\s:—–-]*(?:@|(?:https?:\/\/)?t\.me\/)([a-z][a-z0-9_]{3,31})(?=$|[\s,;!)]|\.(?:\s|$))/iu)?.[1];
  if (username) return 'https://t.me/' + username;
  const number = internationalPhone(phone);
  return number ? 'https://t.me/' + number : undefined;
}
