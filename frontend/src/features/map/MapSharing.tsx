import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, requestApi, requestJson, type ResponseBody } from '@/lib/api';
import { Link } from 'react-router-dom';
import { sharingRegions } from './mapDefaults';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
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
      reject(new Error('Геолокация недоступна в этом браузере.'));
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
    return 'Доступ к геолокации закрыт. Разрешите его в настройках браузера, чтобы показать себя.';
  return 'Не удалось определить или сохранить позицию. Проверьте соединение и попробуйте ещё раз.';
}
export function MapSharing(props: Props) {
  const { data, error, retry } = useApiGet(path);
  if (error)
    return <RequestError message="Не удалось проверить видимость вашей позиции." retry={retry} />;
  if (!data) return <p role="status">Проверяем видимость…</p>;
  return <SharingForm {...props} initial={data.presence} />;
}
function SharingForm({
  initial,
  defaultRegion,
  defaultBike,
  onShare,
  onHide,
}: Props & { initial: Initial }) {
  const [regionOverride, setRegion] = useState<string>();
  const region = regionOverride ?? defaultRegion;
  const [bikeOverride, setBike] = useState<string>();
  const bike = bikeOverride ?? defaultBike;
  const [km, setKm] = useState(String(initial?.kmToday ?? 0));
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
        setNotice('Отметка скрыта.');
        onHide();
      }
    } catch {
      if (mounted.current) setNotice('Не удалось скрыть отметку. Повторите попытку.');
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
          setNotice('Показ изменён в другой вкладке. Обновите страницу.');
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
          region,
          bikeType: bike,
          kmToday: Number(km),
          consent: true,
        }),
      });
      if (!mounted.current) return;
      setPublished(true);
      setVersion(result.version);
      onShare(region, point);
    } catch (e) {
      if (mounted.current) setNotice(failure(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void share();
      }}
    >
      <p>
        {version
          ? 'Ваша позиция видна и обновляется.'
          : published
            ? 'На карте видна последняя позиция. Обновите её, чтобы вернуться онлайн.'
            : 'Ваша позиция скрыта.'}
      </p>
      <p className="text-sm text-zinc-400">
        После включения все посетители увидят отметку с точностью около километра. Пока карта
        открыта, позиция обновляется. Через 2 минуты без обновлений отметка уйдёт из «Онлайн», через
        24 часа исчезнет совсем.
      </p>
      <p className="text-sm text-zinc-400">
        Регион и модель мотоцикла взяты из{' '}
        <Link className="text-accent underline" to="/profile/settings">
          настроек профиля
        </Link>
        . Здесь их можно изменить для этой поездки.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <p className="mb-1 text-sm">Мой регион</p>
          <Select
            aria-label="Мой регион"
            options={sharingRegions}
            value={region}
            onChange={setRegion}
          />
        </div>
        <label className="text-sm">
          Модель мотоцикла
          <Input
            value={bike}
            maxLength={80}
            placeholder="Например, Honda Africa Twin"
            onChange={(e) => setBike(e.target.value)}
          />
        </label>
        <label className="text-sm">
          Км сегодня
          <Input
            type="number"
            min="0"
            max="3000"
            step="1"
            required
            value={km}
            onChange={(e) => setKm(e.target.value)}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy}>
          {published ? 'Обновить мою позицию' : 'Показать меня на карте'}
        </Button>
        {published && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void hide()}>
            Скрыть меня
          </Button>
        )}
      </div>
      {busy && <p role="status">Обрабатываем запрос…</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  );
}
