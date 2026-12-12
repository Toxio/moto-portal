import { PlaceSubmission } from './PlaceSubmission';
import { PlaceMarker } from './MapPlaces';
import { placeOptions } from './placeCategories';
import { useApiGet } from '@/hooks/useApiGet';
import { t } from '@/lib/language';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMap } from 'react-leaflet';
import { Disclosure } from '@/components/ui/Disclosure';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useAuth } from '@/features/auth/AuthContext';
import { useMapBikers } from '@/hooks/useMapBikers';
import { REGIONS } from '@/lib/types';
import { getRegionCenter } from './mapUtils';
import { profileMapRegion } from './mapDefaults';
import { MapSharing, type Location } from './MapSharing';
import { MapFrame, RiderMarker } from './MapFrame';

type View = { region: string; point?: Location };
function Viewport({ view, onBounds }: { view: View; onBounds: (bounds: string) => void }) {
  const map = useMap();
  useEffect(() => {
    const { region, point } = view;
    map.setView(
      point ?? getRegionCenter(region),
      point ? 11 : region === 'Все регионы' || region === 'Другой регион' ? 5 : 10,
      { animate: false },
    );
    function report() {
      const b = map.getBounds();
      onBounds(
        new URLSearchParams({
          west: String(Math.max(-180, b.getWest())),
          east: String(Math.min(180, b.getEast())),
          north: String(Math.min(90, b.getNorth())),
          south: String(Math.max(-90, b.getSouth())),
        }).toString(),
      );
    }
    report();
    map.on('moveend resize', report);
    return () => {
      map.off('moveend resize', report);
    };
  }, [map, view, onBounds]);
  return null;
}
export function BikersMap({
  height = 500,
  showControls = true,
  defaultRegion,
  onlineOnly = false,
}: {
  height?: number;
  showControls?: boolean;
  defaultRegion?: string;
  onlineOnly?: boolean;
}) {
  const { user, openAuthModal, loading } = useAuth();
  const region = defaultRegion ?? profileMapRegion(user);
  const [selectedView, setView] = useState<View | null>(null);
  const view = useMemo(() => selectedView ?? { region }, [selectedView, region]);
  const [bounds, setBounds] = useState('');
  const [mode, setMode] = useState('online');
  const query = new URLSearchParams(bounds);
  query.set('mode', onlineOnly ? 'online' : mode);
  if (view.region !== 'Все регионы') query.set('region', view.region);
  const { data, error, refresh } = useMapBikers(bounds ? query.toString() : '');
  const types = useApiGet('/api/v1/map/place-types', '', undefined, showControls);
  const placeQuery = new URLSearchParams(bounds);
  if (view.region !== 'Все регионы') placeQuery.set('region', view.region);
  const [category, setCategory] = useState('');
  if (category) placeQuery.set('kind', category);
  const places = useApiGet(
    '/api/v1/map/places',
    placeQuery.toString(),
    undefined,
    !!bounds,
    JSON.stringify([view.region, category]),
  );
  const groups = useMemo(() => {
    const points = new Map<string, NonNullable<typeof data>['items']>();
    for (const rider of data?.items ?? []) {
      const key = rider.lat + ',' + rider.lng;
      const group = points.get(key);
      if (group) group.push(rider);
      else points.set(key, [rider]);
    }
    return Array.from(points.entries());
  }, [data]);
  const share = useCallback(
    (region: string, point: Location) => {
      setView({ region, point });
      refresh();
    },
    [refresh],
  );
  return (
    <div className="space-y-4">
      {showControls && (
        <>
          {user ? (
            <MapSharing
              key={user.id}
              defaultRegion={profileMapRegion(user)}
              defaultBike={user.bikeType ?? ''}
              onShare={share}
              onHide={refresh}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-11 w-full sm:w-auto"
                disabled={loading}
                onClick={openAuthModal}
              >
                {t('Показать меня на карте')}
              </Button>
              <Button
                className="min-h-11 border border-red-500 bg-red-950 text-red-100 hover:bg-red-900"
                disabled={loading}
                onClick={openAuthModal}
              >
                SOS
              </Button>
            </div>
          )}
          <Disclosure title={t('Фильтры')} preferenceKey="la-moto-map-filters">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-52">
                <p className="mb-1 text-sm text-zinc-300">{t('Регион карты')}</p>
                <Select
                  options={REGIONS.map((value) => ({ value, label: t(value) }))}
                  aria-label={t('Регион карты')}
                  value={view.region}
                  onChange={(region) => setView({ region })}
                />
              </div>
              <div className="min-w-44">
                <p className="mb-1 text-sm text-zinc-300">{t('Места на карте')}</p>
                <Select
                  aria-label={t('Места на карте')}
                  value={category}
                  options={[
                    { value: '', label: t('Все места') },
                    ...placeOptions(types.data?.items ?? []),
                  ]}
                  onChange={setCategory}
                />
              </div>
              <div
                role="group"
                aria-label={t('Активность')}
                className="flex gap-1 rounded-xl border border-white/10 p-1"
              >
                {[
                  ['online', 'Онлайн'],
                  ['all', t('Все за сутки')],
                ].map(([value, label]) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={mode === value ? 'primary' : 'ghost'}
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          </Disclosure>
        </>
      )}
      <MapFrame
        center={getRegionCenter(region)}
        height={showControls ? 'min(58svh, ' + height + 'px)' : height}
      >
        <Viewport view={view} onBounds={setBounds} />
        {places.data?.items.map((place) => (
          <PlaceMarker key={place.id} place={place} />
        ))}
        {groups.map(([key, riders]) => (
          <RiderMarker key={key} riders={riders} />
        ))}
      </MapFrame>
      {types.error && (
        <RequestError message={t('Не удалось загрузить типы мест.')} retry={types.retry} />
      )}
      {places.error && (
        <RequestError message={t('Не удалось загрузить места.')} retry={places.retry} />
      )}
      {places.data?.hasMore && (
        <p className="text-sm text-zinc-400">
          {t('Приблизьте карту, чтобы увидеть остальные места.')}
        </p>
      )}
      {error ? (
        <RequestError message={t('Не удалось обновить отметки.')} retry={refresh} />
      ) : (
        <p className="text-sm text-zinc-400" role="status">
          {!data
            ? t('Загружаем отметки…')
            : data.hasMore
              ? t('Показаны 300 байкеров. Приблизьте карту для уточнения.')
              : data.items.length
                ? t('Байкеров в этой области: ') + data.items.length
                : t('В этой области пока нет видимых байкеров.')}
        </p>
      )}
      {showControls && <PlaceSubmission types={types.data?.items ?? []} />}
    </div>
  );
}
