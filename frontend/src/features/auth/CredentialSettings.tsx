import { useId, useState, type FormEvent } from 'react';
import { PasswordField } from './PasswordField';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { Input } from '@/components/ui/Input';
import { ApiError, requestApi } from '@/lib/api';
import { useAuth, type Account } from './AuthContext';

const normalizeEmail = (value: string) => value.trim().toLowerCase();

function CredentialForm({ user, field }: { user: Account; field: 'email' | 'password' }) {
  const { refresh } = useAuth();
  const changingEmail = field === 'email';
  const currentEmail = user.loginEmail || user.email || '';
  const [email, setEmail] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [checkConfirmation, setCheckConfirmation] = useState(false);
  const mismatchId = useId();
  const [password, setPassword] = useState('');
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedRevision, setSavedRevision] = useState(0);
  const [reauth, setReauth] = useState(false);
  const [feedback, setFeedback] = useState('');
  const mismatch = changingEmail
    ? normalizeEmail(email) !== normalizeEmail(confirmation)
    : password !== confirmation;
  const showMismatch = checkConfirmation && !!confirmation && mismatch;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mismatch) {
      setCheckConfirmation(true);
      event.currentTarget.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus();
      return;
    }
    setBusy(true);
    setFeedback('');
    setReauth(false);
    try {
      const changes = changingEmail
        ? { email: normalizeEmail(email) }
        : { newPassword: password, ...(!user.loginEmail && { email: currentEmail }) };
      await requestApi('/api/v1/me/credentials', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...changes, ...(user.loginEmail && { currentPassword: current }) }),
      });
      setEmail('');
      setConfirmation('');
      setCheckConfirmation(false);
      setPassword('');
      setCurrent('');
      setSavedRevision((n) => n + 1);
      await refresh();
      setFeedback(changingEmail ? 'Почта обновлена.' : 'Пароль сохранён.');
    } catch (err) {
      setReauth(err instanceof ApiError && err.code === 'REAUTH_REQUIRED');
      setFeedback(err instanceof ApiError ? err.message : 'Не удалось сохранить изменения.');
    } finally {
      setBusy(false);
    }
  }

  if (!changingEmail && !currentEmail) {
    return (
      <p className="text-sm">
        Сначала укажите адрес в разделе «Сменить почту». Он понадобится для входа с паролем.
      </p>
    );
  }
  return (
    <form onSubmit={save} method="post" className="space-y-3" onChange={() => setFeedback('')}>
      <fieldset key={savedRevision} disabled={busy} className="grid max-w-lg min-w-0 gap-3">
        {changingEmail && (
          <>
            <div className="text-sm">
              <p className="text-muted">Текущая почта</p>
              <p className="font-medium wrap-anywhere">{currentEmail || 'Пока не указана'}</p>
            </div>
            <label className="grid gap-1 text-sm">
              Новая почта
              <Input
                type="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Повторите новую почту
              <Input
                name="confirmation"
                type="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={254}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                onBlur={() => setCheckConfirmation(true)}
                aria-invalid={showMismatch || undefined}
                aria-describedby={showMismatch ? mismatchId : undefined}
              />
            </label>
            {showMismatch && (
              <p id={mismatchId} role="alert" className="text-sm text-red-300">
                Адреса не совпадают. Проверьте новую почту в обоих полях.
              </p>
            )}
          </>
        )}
        {user.loginEmail && (
          <PasswordField
            label="Текущий пароль"
            toggleLabel="Показывать текущий пароль"
            autoComplete="current-password"
            required
            maxLength={128}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        )}
        {!changingEmail && (
          <>
            <PasswordField
              label="Новый пароль"
              toggleLabel="Показывать новый пароль"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="new-password-help"
            />
            <p className="text-muted text-xs" id="new-password-help">
              От 12 до 128 символов.
            </p>
            <PasswordField
              label="Повторите новый пароль"
              toggleLabel="Показывать повторно введённый пароль"
              name="confirmation"
              autoComplete="new-password"
              required
              maxLength={128}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              onBlur={() => setCheckConfirmation(true)}
              aria-invalid={showMismatch || undefined}
              aria-describedby={showMismatch ? mismatchId : undefined}
            />
            {showMismatch && (
              <p id={mismatchId} role="alert" className="text-sm text-red-300">
                Пароли не совпадают. Введите новый пароль ещё раз.
              </p>
            )}
          </>
        )}
        <Button
          className="justify-self-start"
          type="submit"
          disabled={
            busy ||
            (changingEmail
              ? !email || normalizeEmail(email) === normalizeEmail(currentEmail)
              : !password)
          }
        >
          {changingEmail ? 'Сохранить почту' : 'Сохранить пароль'}
        </Button>
      </fieldset>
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
    </form>
  );
}

export function CredentialSettings({ user }: { user: Account }) {
  return (
    <div className="mt-4 space-y-3">
      <Disclosure title="Сменить почту">
        <CredentialForm user={user} field="email" />
      </Disclosure>
      <Disclosure title={user.loginEmail ? 'Сменить пароль' : 'Создать пароль'}>
        <CredentialForm user={user} field="password" />
      </Disclosure>
    </div>
  );
}
