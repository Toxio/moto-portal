import { t } from '@/lib/language';
import { legacyIcons, motorcycleIcons } from './bikeIcons';
import { ProfileAvatar } from './ProfileAvatar';
import type { Account } from './AuthContext';

export function BikeIconPicker({
  bikeIcon,
  onChange,
  avatarUrl,
  useAvatar,
  onAvatar,
}: {
  bikeIcon: string;
  onChange: (icon: Account['bikeIcon']) => void;
  avatarUrl?: string | null;
  useAvatar?: boolean;
  onAvatar?: () => void;
}) {
  const options = { ...motorcycleIcons, ...legacyIcons };
  const card =
    'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-center text-xs has-checked:border-accent has-checked:bg-accent/15 has-focus-visible:ring-2 has-focus-visible:ring-white';
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm">{t('Иконка на карте')}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {avatarUrl && onAvatar && (
          <label className={card}>
            <input
              type="radio"
              name="bikeIcon"
              className="sr-only"
              checked={!!useAvatar}
              onChange={onAvatar}
            />
            <img src={avatarUrl} alt="" className="size-9 rounded-full object-cover" />
            Моя аватарка
          </label>
        )}
        {(Object.keys(options) as (keyof typeof options)[]).map((icon) => (
          <label key={icon} className={card}>
            <input
              type="radio"
              name="bikeIcon"
              className="sr-only"
              checked={!useAvatar && bikeIcon === icon}
              onChange={() => onChange(icon)}
            />
            <span aria-hidden="true" className="grid h-9 w-12 place-items-center text-xl">
              <ProfileAvatar icon={icon} />
            </span>
            {t(options[icon])}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
