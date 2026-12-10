import { t } from '@/lib/language';
import { Input } from './Input';

export function PhoneInput(
  props: Pick<
    React.InputHTMLAttributes<HTMLInputElement>,
    'name' | 'value' | 'defaultValue' | 'onChange' | 'required'
  >,
) {
  return (
    <Input
      {...props}
      type="tel"
      autoComplete="tel"
      maxLength={32}
      placeholder="+380 67 123 45 67"
      pattern={String.raw`[ ]*\+?(?:[ \(\)\-]*[0-9]){7,15}[ \(\)\-]*`}
      title={t('Введите номер телефона с кодом страны или города.')}
    />
  );
}
