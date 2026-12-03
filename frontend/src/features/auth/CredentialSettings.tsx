import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, requestApi } from '@/lib/api';
import { useAuth, type Account } from './AuthContext';

export function CredentialSettings({ user }: { user: Account }) {
  const { refresh } = useAuth();
  const initial = user.loginEmail ?? user.email ?? '';
  const [email, setEmail] = useState(initial);
  const [password, setPassword] = useState('');
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [reauth, setReauth] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    setReauth(false);
    try {
      const changedEmail = email.trim().toLowerCase();
      await requestApi('/api/v1/me/credentials', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(changedEmail !== initial || !user.loginEmail ? { email: changedEmail } : {}),
          ...(password ? { newPassword: password } : {}),
          ...(user.loginEmail ? { currentPassword: current } : {}),
        }),
      });
      setEmail(changedEmail);
      setPassword('');
      setCurrent('');
      setShown(false);
      await refresh();
      setFeedback('Данные сохранены.');
    } catch (err) {
      setReauth(err instanceof ApiError && err.code === 'REAUTH_REQUIRED');
      setFeedback(err instanceof ApiError ? err.message : 'Не удалось сохранить изменения.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="glass-panel mt-4 space-y-4 rounded-xl p-5 sm:p-6">
      <h2 className="text-xl font-semibold">Почта и пароль</h2>
      <form onSubmit={save} method="post">
        <fieldset disabled={busy} className="grid max-w-lg min-w-0 gap-3">
          <label className="grid gap-1 text-sm">
            Электронная почта
            <Input
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {user.loginEmail && (
            <label className="grid gap-1 text-sm">
              Текущий пароль
              <Input
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
          )}
          <label className="grid gap-1 text-sm">
            {user.loginEmail ? 'Новый пароль' : 'Создать пароль для входа в La Moto'}
            <Input
              type={shown ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="new-password-help"
            />
          </label>
          <p className="text-muted text-xs" id="new-password-help">
            От 12 до 128 символов. Для смены только почты оставьте поле пустым.
          </p>
          {password && (
            <button
              className="justify-self-start text-sm underline"
              type="button"
              aria-pressed={shown}
              onClick={() => setShown(!shown)}
            >
              {shown ? 'Скрыть новый пароль' : 'Показать новый пароль'}
            </button>
          )}
          <Button
            className="justify-self-start"
            type="submit"
            disabled={busy || (!password && email.trim().toLowerCase() === initial)}
          >
            Сохранить данные
          </Button>
        </fieldset>
      </form>
      {feedback && (
        <p role="status" className="text-sm">
          {feedback}
        </p>
      )}
      {reauth && ['google', 'facebook', 'telegram'].includes(user.provider) && (
        <a
          className="text-accent underline"
          href={'/api/v1/auth/' + user.provider + '/start?returnTo=%2Fprofile%2Fsettings'}
        >
          Подтвердить вход
        </a>
      )}
    </section>
  );
}
