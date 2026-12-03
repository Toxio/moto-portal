import { t } from '@/lib/language';
import { useId, useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/Input';

type Props = Omit<ComponentProps<typeof Input>, 'type' | 'id'> & {
  label: string;
  toggleLabel: string;
};

export function PasswordField({ label, toggleLabel, ...props }: Props) {
  const passwordId = useId();
  const [showPassword, setShowPassword] = useState(false);
  return (
    <div className="grid gap-1">
      <label htmlFor={passwordId} className="text-sm">
        {label}
      </label>
      <div className="relative">
        <Input
          {...props}
          id={passwordId}
          type={showPassword ? 'text' : 'password'}
          className="pr-12 text-sm"
        />
        <button
          type="button"
          aria-controls={passwordId}
          aria-label={toggleLabel}
          aria-pressed={showPassword}
          title={showPassword ? t('Скрыть пароль') : t('Показать пароль')}
          className="text-muted focus-visible:ring-accent absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg hover:text-white focus-visible:ring-2 focus-visible:outline-none"
          onClick={() => setShowPassword((shown) => !shown)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {showPassword && <path d="m3 3 18 18" />}
          </svg>
        </button>
      </div>
    </div>
  );
}
