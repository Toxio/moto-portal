import { t } from '@/lib/language';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, requestApi, requestJson, type ResponseBody } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';

const path = '/api/v1/me/map-presence';
type Initial = ResponseBody<typeof path>['presence'];
export type Location = { lat: number; lng: number };
type Props = {
  defaultRegion: string;
  defaultBike: string;
  onShare: (region: string, point: Location) => void;
  onHide: () => void;
};
function locate(): Promise<Location> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error(t('Геолокация недоступна в этом браузере.')));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          lat: Math.round(coords.latitude * 100) / 100,
          lng: Math.round(coords.longitude * 100) / 100,
        }),
      (e) => reject(e),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 30000 },
    );
  });
}
function failure(e: unknown) {
  if (e instanceof ApiError) return e.message;
  if (e && typeof e === 'object' && 'code' in e && e.code === 1)
    return t(
      'Доступ к геолокации закрыт. Разрешите его в настройках браузера, чтобы показать себя.',
    );
  return t(
    'Не удалось определить или сохранить позицию. Проверьте соединение и попробуйте ещё раз.',
  );
}
export function MapSharing(props: Props) {
  const { data, error, retry } = useApiGet(path);
  if (error)
    return (
      <RequestError message={t('Не удалось проверить видимость вашей позиции.')} retry={retry} />
    );
  if (!data) return <p role="status">{t('Проверяем видимость…')}</p>;
  return <SharingForm {...props} initial={data.presence} />;
}
function SharingForm({
  initial,
  defaultRegion,
  defaultBike,
  onShare,
  onHide,
}: Props & { initial: Initial }) {
  const [published, setPublished] = useState(!!initial);
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const hide = useCallback(async () => {
    setBusy(true);
    setVersion('');
    try {
      await requestApi(path, { method: 'DELETE' });
      if (mounted.current) {
        setPublished(false);
        setNotice(t('Отметка скрыта.'));
        onHide();
      }
    } catch {
      if (mounted.current) setNotice(t('Не удалось скрыть отметку. Повторите попытку.'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [onHide]);
  useEffect(() => {
    if (!version) return;
    const controller = new AbortController();
    let pending = false;
    async function tick() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const point = await locate();
        if (controller.signal.aborted) return;
        await requestApi(path, {
          method: 'PATCH',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...point, version }),
        });
        if (!controller.signal.aborted) setNotice('');
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 409) {
          setVersion('');
          setNotice(t('Показ изменён в другой вкладке. Обновите страницу.'));
          onHide();
        } else if (e && typeof e === 'object' && 'code' in e && e.code === 1) {
          void hide();
        } else setNotice(failure(e));
      } finally {
        pending = false;
      }
    }
    const timer = window.setInterval(() => void tick(), 45000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [version, hide, onHide]);
  async function share() {
    setBusy(true);
    setNotice('');
    try {
      const point = await locate();
      if (!mounted.current) return;
      const result = await requestJson<{ version: string }>(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...point,
          region: defaultRegion,
          bikeType: defaultBike,
          kmToday: initial?.kmToday ?? 0,
          consent: true,
        }),
      });
      if (!mounted.current) return;
      setPublished(true);
      setVersion(result.version);
      onShare(defaultRegion, point);
    } catch (e) {
      if (mounted.current) setNotice(failure(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <Button
        type="button"
        className="min-h-11 w-full sm:w-auto"
        variant={published ? 'secondary' : 'primary'}
        disabled={busy}
        onClick={() => void (published ? hide() : share())}
      >
        {published ? t('Скрыть меня с карты') : t('Показать меня на карте')}
      </Button>
      <p className="text-sm text-zinc-400">
        {t('Все посетители увидят вашу примерную позицию с точностью около километра.')}
      </p>
      {busy && <p role="status">{t('Обрабатываем запрос…')}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
