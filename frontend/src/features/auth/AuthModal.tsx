import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { RequestError } from '@/components/ui/RequestError';
import { useApiGet } from '@/hooks/useApiGet';
import { useAuth, type DevPersona } from './AuthContext';

const providerNames = { google: 'Google', telegram: 'Telegram', facebook: 'Facebook' };
const localAccounts = {
  'dev-a': 'Войти как Райдер A',
  'dev-b': 'Войти как Райдер B',
  'dev-admin': 'Войти как администратор',
} satisfies Record<DevPersona, string>;
const callbackErrors: Record<string, string> = {
  cancelled: 'Вход отменён. Вы можете попробовать ещё раз.',
  expired: 'Время для входа истекло. Начните вход заново.',
  failed: 'Не удалось подтвердить вход. Попробуйте ещё раз.',
};

function LoginOptions({ returnTo, onSignedIn }: { returnTo: string; onSignedIn: () => void }) {
  const { data, loading, error, retry } = useApiGet('/api/v1/auth/providers');
  const { loginDev } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function localLogin(persona: DevPersona) {
    setBusy(true);
    setFailed(false);
    try {
      await loginDev(persona);
      onSignedIn();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p role="status">Загружаем способы входа…</p>;
  if (error || !data)
    return <RequestError message="Не удалось загрузить способы входа." retry={retry} />;
  return (
    <div className="space-y-4">
      {data.providers.map((provider) => (
        <a
          className="bg-secondary block rounded-lg border border-white/10 px-4 py-2 text-center font-medium hover:border-white/30"
          key={provider}
          href={'/api/v1/auth/' + provider + '/start?' + new URLSearchParams({ returnTo })}
        >
          Войти через {providerNames[provider]}
        </a>
      ))}
      {data.devLogin && (
        <fieldset disabled={busy} className="grid gap-2">
          <legend className="text-muted mb-2 text-sm">Локальные тестовые аккаунты</legend>
          {(Object.keys(localAccounts) as DevPersona[]).map((persona) => (
            <Button key={persona} variant="secondary" onClick={() => void localLogin(persona)}>
              {localAccounts[persona]}
            </Button>
          ))}
        </fieldset>
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-300">
          Не удалось войти. Попробуйте ещё раз.
        </p>
      )}
      {!data.providers.length && !data.devLogin && (
        <p className="text-muted">Вход пока недоступен.</p>
      )}
    </div>
  );
}

export function AuthModal() {
  const { showAuthModal, closeAuthModal } = useAuth();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const errorCode = params.get('authError');
  const withoutError = new URLSearchParams(params);
  withoutError.delete('authError');
  const query = withoutError.toString();
  const returnTo = location.pathname + (query ? '?' + query : '') + location.hash;

  function close() {
    closeAuthModal();
    if (errorCode) setParams(withoutError, { replace: true });
  }
  return (
    <Modal open={showAuthModal || !!errorCode} onClose={close} title="Вход в La Moto">
      {errorCode && (
        <p role="alert" className="mb-4 text-sm text-red-300">
          {Object.hasOwn(callbackErrors, errorCode)
            ? callbackErrors[errorCode]
            : callbackErrors.failed}
        </p>
      )}
      <LoginOptions returnTo={returnTo} onSignedIn={close} />
    </Modal>
  );
}
