import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { t } from '@/lib/language';
import { isStandalonePwa } from '@/lib/pwa';

export function BadgePermission() {
  const [permission, setPermission] = useState(() =>
    typeof Notification === 'undefined' ? undefined : Notification.permission,
  );
  const [failed, setFailed] = useState(false);
  if (
    !isStandalonePwa() ||
    typeof navigator.setAppBadge !== 'function' ||
    !/Mac|iPhone|iPad|iPod/.test(navigator.platform) ||
    !permission ||
    permission === 'granted'
  )
    return null;

  if (permission === 'denied')
    return (
      <p className="text-sm text-zinc-400">
        {t(
          'Чтобы видеть счётчик на иконке, разрешите уведомления и значки La Moto в настройках устройства.',
        )}
      </p>
    );
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        onClick={async () => {
          try {
            setFailed(false);
            setPermission(await Notification.requestPermission());
          } catch {
            setFailed(true);
          }
        }}
      >
        {t('Включить счётчик на иконке')}
      </Button>
      {failed && (
        <p role="status" className="text-sm text-zinc-400">
          {t('Проверьте разрешение на уведомления в настройках устройства.')}
        </p>
      )}
    </div>
  );
}
