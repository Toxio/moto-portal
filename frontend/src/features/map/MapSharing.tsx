import { t } from '@/lib/language';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, requestApi, requestJson, type ResponseBody } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';

import { sosReasons, type MapSos } from './sos';

const path = '/api/v1/me/map-presence';
type Initial = ResponseBody<typeof path>['presence'];
export type Location = { lat: number; lng: number };
const actionSize = 'min-h-11 w-full sm:w-56';
const sosStyle = actionSize + ' border border-red-500 bg-red-950 text-red-100 hover:bg-red-900';
type Props = {
  children: ReactNode;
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
  const { user, openAuthModal, loading } = useAuth();
  const { data, error, retry } = useApiGet(path, '', undefined, !!user);
  if (!user)
    return (
      <>
        <Button className={actionSize} disabled={loading} onClick={openAuthModal}>
          {t('Показать меня на карте')}
        </Button>
        {props.children}
        <Button className={sosStyle} variant="ghost" disabled={loading} onClick={openAuthModal}>
          SOS
        </Button>
      </>
    );
  if (!data)
    return (
      <>
        {error ? (
          <RequestError
            message={t('Не удалось проверить видимость вашей позиции.')}
            retry={retry}
          />
        ) : (
          <p role="status">{t('Проверяем видимость…')}</p>
        )}
        {props.children}
      </>
    );
  return <SharingForm {...props} initial={data.presence} />;
}
function SharingForm({
  initial,
  children,
  defaultRegion,
  defaultBike,
  onShare,
  onHide,
}: Props & { initial: Initial }) {
  const [published, setPublished] = useState(!!initial && !initial.sosOnly);
  const [sos, setSos] = useState(initial?.sos ?? null);
  const [choosing, setChoosing] = useState(false);
  const [reason, setReason] = useState<MapSos['reason']>();
  useEffect(() => {
    if (!sos) return;
    const timer = window.setTimeout(
      () => {
        setSos(null);
        onHide();
      },
      Math.max(0, Date.parse(sos.until) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [sos, onHide]);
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
        setSos(null);
        setChoosing(false);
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
  async function sendSos() {
    if (!reason || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const point = await locate();
      if (!mounted.current) return;
      const result = await requestJson<{ presence: Initial }>(path + '/sos', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...point,
          region: defaultRegion,
          bikeType: defaultBike,
          reason,
          consent: true,
        }),
      });
      if (!mounted.current) return;
      setSos(result.presence?.sos ?? null);
      setPublished(!!result.presence && !result.presence.sosOnly);
      setChoosing(false);
      onShare(defaultRegion, point);
    } catch (e) {
      if (mounted.current) setNotice(failure(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function cancelSos() {
    setBusy(true);
    setNotice('');
    try {
      const result = await requestJson<{ presence: Initial }>(path + '/sos', { method: 'DELETE' });
      if (!mounted.current) return;
      setSos(result.presence?.sos ?? null);
      setPublished(!!result.presence && !result.presence.sosOnly);
      setNotice(t('Сигнал SOS снят.'));
      onHide();
    } catch {
      if (mounted.current) setNotice(t('Не удалось снять SOS. Повторите попытку.'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      {(!sos || published) && (
        <div className="space-y-2">
          <Button
            type="button"
            className={actionSize}
            variant={published ? 'secondary' : 'primary'}
            disabled={busy}
            onClick={() => void (published ? hide() : share())}
          >
            {published ? t('Скрыть меня с карты') : t('Показать меня на карте')}
          </Button>
          <p className="text-sm text-zinc-400">
            {t('Все посетители увидят вашу примерную позицию с точностью около километра.')}
          </p>
        </div>
      )}
      {children}
      <div className="space-y-2">
        <Button
          type="button"
          className={sosStyle}
          variant="ghost"
          disabled={busy}
          aria-expanded={sos ? undefined : choosing}
          onClick={() => {
            if (sos) void cancelSos();
            else {
              setChoosing(!choosing);
              setReason(undefined);
              setNotice('');
            }
          }}
        >
          {sos ? t('Снять SOS') : 'SOS'}
        </Button>
        {sos && (
          <p role="status" className="font-semibold text-red-300">
            SOS · {t(sosReasons[sos.reason])} · {t('до')}{' '}
            {new Date(sos.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
        {choosing && (
          <fieldset disabled={busy} className="space-y-3 rounded-xl border border-red-500/50 p-4">
            <legend className="px-1 font-semibold">{t('Какая помощь нужна?')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(sosReasons).map(([id, label]) => (
                <label
                  key={id}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3"
                >
                  <input
                    type="radio"
                    className="accent-accent"
                    name="sos-reason"
                    value={id}
                    checked={reason === id}
                    onChange={() => setReason(id as MapSos['reason'])}
                  />
                  {t(label)}
                </label>
              ))}
            </div>
            <p className="text-sm text-zinc-300">
              {t(
                'Все посетители карты увидят причину и вашу примерную позицию на два часа или пока вы не снимете SOS. Сигнал предназначен для байкеров. Экстренные службы вызовите отдельно.',
              )}
            </p>
            <Button type="button" disabled={!reason || busy} onClick={() => void sendSos()}>
              {t('Отправить SOS')}
            </Button>
          </fieldset>
        )}
        {busy && <p role="status">{t('Обрабатываем запрос…')}</p>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </>
  );
}
