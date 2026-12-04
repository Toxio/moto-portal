import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { t } from '@/lib/language';
import { applyUnreadAppBadge, isStandalonePwa } from '@/lib/pwa';

export function BadgePermission() {
  const supported =
    isStandalonePwa() &&
    typeof navigator.setAppBadge === 'function' &&
    typeof Notification !== 'undefined' &&
    ('standalone' in navigator || /Mac|iPhone|iPad|iPod/.test(navigator.platform));
  const [permission, setPermission] = useState(() =>
    supported ? Notification.permission : undefined,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!supported) return;
    function resume() {
      if (document.hidden) return;
      setPermission(Notification.permission);
      if (Notification.permission === 'granted')
        void applyUnreadAppBadge().then(
          () => setFailed(false),
          () => setFailed(true),
        );
    }
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [supported]);

  if (!supported) return null;
  const settings = t(
    'Чтобы видеть счётчик на иконке, разрешите уведомления и значки La Moto в настройках устройства.',
  );
  if (permission === 'denied') return <p className="text-sm text-zinc-400">{settings}</p>;

  async function enable() {
    try {
      setFailed(false);
      const next =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      setPermission(next);
      if (next === 'granted') await applyUnreadAppBadge();
    } catch {
      setFailed(true);
    }
  }

  return (
    <div>
      {permission === 'granted' ? (
        <details className="text-sm text-zinc-400">
          <summary className="cursor-pointer">{t('Счётчик на иконке приложения')}</summary>
          <p className="my-2">{settings}</p>
          <Button size="sm" variant="secondary" onClick={enable}>
            {t('Обновить счётчик')}
          </Button>
        </details>
      ) : (
        <Button size="sm" variant="secondary" onClick={enable}>
          {t('Включить счётчик на иконке')}
        </Button>
      )}
      {failed && (
        <p role="status" className="text-sm text-zinc-400">
          {t('Проверьте разрешение на уведомления в настройках устройства.')}
        </p>
      )}
    </div>
  );
}
