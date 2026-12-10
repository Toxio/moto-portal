import { t } from '@/lib/language';

export type MessengerSelection = { allowTelegram: boolean; allowViber: boolean };

export function MessengerChoices({
  value,
  onChange,
}: {
  value: MessengerSelection;
  onChange: (selection: MessengerSelection) => void;
}) {
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">{t('Куда можно писать')}</legend>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['allowTelegram', 'Telegram'],
            ['allowViber', 'Viber'],
          ] as const
        ).map(([key, label]) => (
          <label
            key={key}
            className="has-checked:border-accent inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3 text-sm"
          >
            <input
              type="checkbox"
              className="accent-accent"
              checked={value[key]}
              onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
      <p className="text-muted text-xs">
        {t('Для связи используется номер телефона из объявления.')}
      </p>
    </fieldset>
  );
}
