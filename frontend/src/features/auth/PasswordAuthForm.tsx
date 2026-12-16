import { t } from '@/lib/language';
import { useState, type FormEvent } from 'react';
import { PasswordField } from './PasswordField';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, requestJson } from '@/lib/api';
import { BikeIconPicker } from './BikeIconPicker';
import { useAuth, type RegistrationFields } from './AuthContext';

function failureMessage(error: unknown, registering: boolean) {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CODE') return t('Код неверный или срок действия истёк.');
    if (error.code === 'MAIL_UNAVAILABLE')
      return t('Не удалось отправить письмо. Попробуйте позже.');
    if (error.code === 'INVALID_CREDENTIALS') return t('Неверная почта или пароль.');
    if (error.code === 'EMAIL_TAKEN') return t('Эта почта уже занята. Попробуйте войти.');
    if (error.status === 429) return t('Слишком много попыток. Попробуйте позже.');
    if (error.status === 400) return t('Проверьте введённые данные.');
  }
  return registering
    ? t('Не удалось создать профиль. Попробуйте ещё раз.')
    : t('Не удалось войти. Попробуйте ещё раз.');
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [pending, setPending] = useState<{ challenge: string; email: string } | null>(null);
  const [code, setCode] = useState('');
  async function sendCode(email: string) {
    const { challenge } = await requestJson<{ challenge: string }>('/api/v1/auth/register/code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    setPending({ challenge, email });
    setCode('');
  }
  async function resend() {
    if (!pending) return;
    setBusy(true);
    setError('');
    try {
      await sendCode(pending.email);
    } catch (cause) {
      setError(failureMessage(cause, true));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password'));
    setBusy(true);
    setError('');
    try {
      if (registering) {
        if (!pending) {
          await sendCode(email);
          return;
        }
        await register({
          email,
          password,
          bikeIcon,
          nickname: String(data.get('nickname')).trim(),
          challenge: pending.challenge,
          code,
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
        <div className={pending ? 'hidden' : 'grid gap-3'}>
          {registering && (
            <label className="grid gap-1 text-sm">
              {t('Ник')}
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
            {t('Электронная почта')}
            <Input name="email" type="email" autoComplete="username" maxLength={254} required />
          </label>
          <div className="grid gap-1">
            <PasswordField
              key={registering ? 'new-password' : 'current-password'}
              label="Пароль"
              toggleLabel={t('Показывать пароль')}
              name="password"
              autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? 12 : undefined}
              maxLength={128}
              aria-describedby={registering ? 'password-requirements' : undefined}
              required
            />
            {registering && (
              <span id="password-requirements" className="text-muted text-xs">
                {t('От 12 до 128 символов')}
              </span>
            )}
          </div>
        </div>
        {pending && (
          <>
            <p className="text-sm text-white/80" role="status">
              {t('Код отправлен на')} <strong>{pending.email}</strong>.{' '}
              {t('Он действует 10 минут.')}
            </p>
            <label className="grid gap-1 text-sm">
              {t('Код из письма')}
              <Input
                key={pending.challenge}
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                name="code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <Button type="submit">
          {busy
            ? t('Подождите…')
            : pending
              ? t('Подтвердить и создать профиль')
              : registering
                ? t('Получить код на почту')
                : t('Войти')}
        </Button>
        {pending && (
          <Button variant="secondary" type="button" onClick={() => void resend()}>
            {t('Отправить код ещё раз')}
          </Button>
        )}
        <button
          type="button"
          className="justify-self-center text-sm text-white/80 underline underline-offset-4 hover:text-white"
          onClick={() => {
            setError('');
            if (pending) {
              setPending(null);
              setCode('');
            } else onSwitch();
          }}
        >
          {pending
            ? t('Изменить данные регистрации')
            : registering
              ? t('Уже есть профиль? Войти')
              : t('Зарегистрироваться')}
        </button>
      </fieldset>
    </form>
  );
}
