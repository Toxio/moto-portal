import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { t } from '@/lib/language';
import { isIosDevice, isStandalonePwa } from '@/lib/pwa';
import {
  devicePushState,
  disableDevicePush,
  enableDevicePush,
  supportsWebPush,
} from '@/lib/webPush';

export function PushSettings({ userId }: { userId: string }) {
  const [device, setDevice] = useState<Awaited<ReturnType<typeof devicePushState>>>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pending = useRef<AbortController | null>(null);
  const supported = supportsWebPush();
  const installFirst = isIosDevice() && !isStandalonePwa();
  useEffect(() => {
    if (!supported || installFirst) return;
    const controller = new AbortController();
    pending.current = controller;
    setFailed(false);
    devicePushState(userId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setDevice(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt, userId, supported, installFirst]);

  async function toggle() {
    const signal = pending.current?.signal;
    if (!device || !signal || busy) return;
    setBusy(true);
    setFeedback('');
    try {
      if (device.enabled) {
        await disableDevicePush(device.registration, signal);
        setDevice({ ...device, enabled: false });
      } else if (device.publicKey) {
        const enabled = await enableDevicePush(
          userId,
          device.registration,
          device.publicKey,
          signal,
        );
        setDevice({ ...device, enabled });
        if (!enabled && Notification.permission !== 'denied')
          setFeedback('Разрешение не получено.');
      }
    } catch {
      if (!signal.aborted) setFeedback('Не удалось изменить уведомления. Попробуйте ещё раз.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  let message: string;
  if (installFirst)
    message = 'Добавьте La Moto на экран «Домой» и откройте приложение с его иконки.';
  else if (!supported) message = 'Этот браузер не поддерживает push-уведомления.';
  else if (Notification.permission === 'denied')
    message = 'Разрешите уведомления La Moto в настройках браузера или устройства.';
  else if (!device) message = 'Проверяем настройки…';
  else if (!device.publicKey) message = 'Уведомления временно недоступны.';
  else if (device.enabled) message = 'Уведомления о личных сообщениях включены на этом устройстве.';
  else message = 'Получайте уведомления о личных сообщениях, даже когда La Moto закрыто.';

  return (
    <section className="glass-panel mt-4 space-y-3 rounded-xl p-5 sm:p-6">
      <h2 className="text-xl font-semibold">{t('Уведомления о сообщениях')}</h2>
      {failed ? (
        <RequestError
          message={t('Не удалось загрузить настройки уведомлений.')}
          retry={() => setAttempt((n) => n + 1)}
        />
      ) : (
        <>
          <p role="status" className="text-muted text-sm">
            {t(message)}
          </p>
          {device &&
            (device.enabled || (device.publicKey && Notification.permission !== 'denied')) && (
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={toggle}>
                {device.enabled
                  ? t('Отключить на этом устройстве')
                  : t('Включить на этом устройстве')}
              </Button>
            )}
          {feedback && (
            <p role="status" className="text-sm">
              {t(feedback)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
