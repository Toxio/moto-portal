import { t } from '@/lib/language';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { useAuth } from './AuthContext';

export function AccountRequired({
  children,
  message,
}: {
  children: React.ReactNode;
  message: string;
}) {
  const { user, loading, unavailable, refresh, openAuthModal } = useAuth();
  if (user) return children;
  return (
    <div className="mx-auto max-w-2xl space-y-3 px-4 py-12">
      {loading ? (
        <p role="status">{t('Проверяем вход…')}</p>
      ) : unavailable ? (
        <RequestError message={t('Не удалось проверить вход.')} retry={() => void refresh()} />
      ) : (
        <>
          <p>{message}</p>
          <Button onClick={openAuthModal}>{t('Войти в аккаунт')}</Button>
        </>
      )}
    </div>
  );
}
