import { t } from '@/lib/language';
import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { RequestError } from '@/components/ui/RequestError';
import { useApiGet } from '@/hooks/useApiGet';
import { useAuth, type DevPersona } from './AuthContext';
import { PasswordAuthForm } from './PasswordAuthForm';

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
  if (loading)
    return (
      <p role="status" className="text-muted text-sm">
        {t('Загружаем другие способы входа…')}
      </p>
    );
  if (error || !data)
    return <RequestError message={t('Не удалось загрузить другие способы входа.')} retry={retry} />;
  if (!data.providers.length && !data.devLogin) return null;
  return (
    <div className="space-y-4">
      {data.providers.map((provider) => (
        <a
          className="bg-secondary block rounded-lg border border-white/10 px-4 py-2 text-center font-medium hover:border-white/30"
          key={provider}
          href={'/api/v1/auth/' + provider + '/start?' + new URLSearchParams({ returnTo })}
        >
          {t('Войти через ')}
          {providerNames[provider]}
        </a>
      ))}
      {data.devLogin && (
        <fieldset disabled={busy} className="grid gap-2">
          <legend className="text-muted mb-2 text-sm">{t('Локальные тестовые аккаунты')}</legend>
          {(Object.keys(localAccounts) as DevPersona[]).map((persona) => (
            <Button key={persona} variant="secondary" onClick={() => void localLogin(persona)}>
              {t(localAccounts[persona])}
            </Button>
          ))}
        </fieldset>
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-300">
          {t('Не удалось войти. Попробуйте ещё раз.')}
        </p>
      )}
    </div>
  );
}

function AuthDialog({
  errorCode,
  returnTo,
  close,
}: {
  errorCode: string | null;
  returnTo: string;
  close: () => void;
}) {
  const [registering, setRegistering] = useState(false);
  return (
    <Modal
      open
      onClose={close}
      title={registering ? t('Регистрация в La Moto') : t('Вход в La Moto')}
    >
      {errorCode && !registering && (
        <p role="alert" className="mb-4 text-sm text-red-300">
          {t(
            Object.hasOwn(callbackErrors, errorCode)
              ? callbackErrors[errorCode]
              : callbackErrors.failed,
          )}
        </p>
      )}
      <div className="space-y-5">
        <PasswordAuthForm
          registering={registering}
          onSwitch={() => setRegistering(!registering)}
          onSignedIn={close}
        />
        {!registering && <LoginOptions returnTo={returnTo} onSignedIn={close} />}
      </div>
    </Modal>
  );
}

export function AuthModal() {
  const { showAuthModal, closeAuthModal } = useAuth();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const errorCode = params.get('authError');
  if (!showAuthModal && !errorCode) return null;

  const withoutError = new URLSearchParams(params);
  withoutError.delete('authError');
  const query = withoutError.toString();
  const returnTo = location.pathname + (query ? '?' + query : '') + location.hash;
  function close() {
    closeAuthModal();
    if (errorCode) setParams(withoutError, { replace: true });
  }
  return <AuthDialog errorCode={errorCode} returnTo={returnTo} close={close} />;
}
