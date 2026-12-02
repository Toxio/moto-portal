import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError } from '@/lib/api';
import { BikeIconPicker } from './BikeIconPicker';
import { useAuth, type RegistrationFields } from './AuthContext';

function failureMessage(error: unknown, registering: boolean) {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return 'Неверная почта или пароль.';
    if (error.code === 'EMAIL_TAKEN') return 'Эта почта уже занята. Попробуйте войти.';
    if (error.status === 429) return 'Слишком много попыток. Попробуйте позже.';
    if (error.status === 400) return 'Проверьте введённые данные.';
  }
  return registering
    ? 'Не удалось создать профиль. Попробуйте ещё раз.'
    : 'Не удалось войти. Попробуйте ещё раз.';
}

export function PasswordAuthForm({
  registering,
  onSwitch,
  onSignedIn,
}: {
  registering: boolean;
  onSwitch: () => void;
  onSignedIn: () => void;
}) {
  const { login, register } = useAuth();
  const [bikeIcon, setBikeIcon] = useState<NonNullable<RegistrationFields['bikeIcon']>>('🏍️');
  const passwordId = useId();
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password'));
    setBusy(true);
    setError('');
    try {
      if (registering) {
        await register({
          email,
          password,
          bikeIcon,
          nickname: String(data.get('nickname')).trim(),
        });
      } else {
        await login({ email, password });
      }
      onSignedIn();
    } catch (cause) {
      setError(failureMessage(cause, registering));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className="grid gap-3">
        {registering && (
          <label className="grid gap-1 text-sm">
            Ник
            <Input
              name="nickname"
              autoComplete="nickname"
              maxLength={80}
              pattern={'.*\\S.*'}
              required
            />
          </label>
        )}
        {registering && <BikeIconPicker bikeIcon={bikeIcon} onChange={setBikeIcon} />}
        <label className="grid gap-1 text-sm">
          Электронная почта
          <Input name="email" type="email" autoComplete="username" maxLength={254} required />
        </label>
        <div className="grid gap-1">
          <label htmlFor={passwordId} className="text-sm">
            Пароль
          </label>
          <div className="relative">
            <Input
              id={passwordId}
              key={registering ? 'new-password' : 'current-password'}
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? 12 : undefined}
              maxLength={128}
              aria-describedby={registering ? 'password-requirements' : undefined}
              className="pr-12 text-sm"
              required
            />
            <button
              type="button"
              aria-controls={passwordId}
              aria-label="Показывать пароль"
              aria-pressed={showPassword}
              title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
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
          {registering && (
            <span id="password-requirements" className="text-muted text-xs">
              От 12 до 128 символов
            </span>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <Button type="submit">
          {busy ? 'Подождите…' : registering ? 'Создать профиль' : 'Войти'}
        </Button>
        <button
          type="button"
          className="justify-self-center text-sm text-white/80 underline underline-offset-4 hover:text-white"
          onClick={() => {
            setError('');
            setShowPassword(false);
            onSwitch();
          }}
        >
          {registering ? 'Уже есть профиль? Войти' : 'Зарегистрироваться'}
        </button>
      </fieldset>
    </form>
  );
}
