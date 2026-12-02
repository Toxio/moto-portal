import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { Disclosure } from '@/components/ui/Disclosure';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useAuth } from '@/features/auth/AuthContext';
import { conversationUrl, type Conversation } from '@/features/messaging/api';
import { useMapBikers } from '@/hooks/useMapBikers';
import { REGIONS } from '@/lib/types';
import { ApiError, requestJson } from '@/lib/api';
import { bikerMapIcon, getRegionCenter } from './mapUtils';
import { profileMapRegion } from './mapDefaults';
import { MapSharing, type Location } from './MapSharing';
import 'leaflet/dist/leaflet.css';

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
function ContactBiker({ id }: { id: string }) {
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function open() {
    if (!user) {
      openAuthModal();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const chat = await requestJson<Conversation>('/api/v1/me/conversations/biker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bikerId: id }),
      });
      void navigate(conversationUrl(chat.id));
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? 'Отметка уже недоступна.'
          : 'Не удалось открыть переписку. Повторите попытку.',
      );
      setBusy(false);
    }
  }
  if (user?.id === id) return <strong>Это вы</strong>;
  return (
    <>
      <Button size="sm" disabled={busy} onClick={() => void open()}>
        Написать
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  );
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
          <Disclosure title="Моя видимость на карте">
            {user ? (
              <MapSharing
                key={user.id}
                defaultRegion={profileMapRegion(user)}
                defaultBike={user.bikeType ?? ''}
                onShare={share}
                onHide={refresh}
              />
            ) : (
              <Button disabled={loading} onClick={openAuthModal}>
                Войти, чтобы показать себя
              </Button>
            )}
          </Disclosure>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-52">
              <p className="mb-1 text-sm text-zinc-300">Регион карты</p>
              <Select
                options={REGIONS.map((value) => ({ value, label: value }))}
                aria-label="Регион карты"
                value={view.region}
                onChange={(region) => setView({ region })}
              />
            </div>
            <div
              role="group"
              aria-label="Активность"
              className="flex gap-1 rounded-xl border border-white/10 p-1"
            >
              {[
                ['online', 'Онлайн'],
                ['all', 'Все за сутки'],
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
        </>
      )}
      <div className="relative isolate overflow-hidden rounded-xl border border-white/10">
        <MapContainer
          center={getRegionCenter(region)}
          zoom={10}
          minZoom={3}
          maxBounds={[
            [-85, -180],
            [85, 180],
          ]}
          maxBoundsViscosity={1}
          scrollWheelZoom={false}
          style={{
            height: showControls ? 'min(58svh, ' + height + 'px)' : height,
            minHeight: 250,
            width: '100%',
          }}
        >
          <Viewport view={view} onBounds={setBounds} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            noWrap
          />
          {groups.map(([key, riders]) => {
            const first = riders[0];
            const title = riders.length === 1 ? first.nickname : 'Байкеров рядом: ' + riders.length;
            return (
              <Marker
                key={key}
                position={[first.lat, first.lng]}
                icon={bikerMapIcon(riders.length === 1 ? first.bikeIcon : String(riders.length))}
                title={title}
                alt={title}
              >
                <Popup maxHeight={230}>
                  {riders.map((b) => (
                    <div
                      key={b.id}
                      className="grid min-w-36 gap-1.5 border-b border-zinc-200 py-2 last:border-0"
                    >
                      <strong className="text-base">{b.nickname}</strong>
                      <span>{b.isOnline ? 'Онлайн' : 'Был на карте за сутки'}</span>
                      {b.bikeType && <span>{b.bikeType}</span>}
                      {b.city && <span>{b.city}</span>}
                      <span>{b.kmToday} км сегодня</span>
                      <ContactBiker id={b.id} />
                    </div>
                  ))}
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>
      {error ? (
        <RequestError message="Не удалось обновить отметки." retry={refresh} />
      ) : (
        <p className="text-sm text-zinc-400" role="status">
          {!data
            ? 'Загружаем отметки…'
            : data.hasMore
              ? 'Показаны 300 байкеров. Приблизьте карту для уточнения.'
              : data.items.length
                ? 'Байкеров в этой области: ' + data.items.length
                : 'В этой области пока нет видимых байкеров.'}
        </p>
      )}
    </div>
  );
}
