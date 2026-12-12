import { t } from '@/lib/language';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { divIcon, type Marker as LeafletMarker } from 'leaflet';
import { useAuth } from '@/features/auth/AuthContext';
import type { ResponseBody } from '@/lib/api';
import { ProfileAvatar } from '@/features/auth/ProfileAvatar';
import { bikerMapIcon } from './mapUtils';
import 'leaflet/dist/leaflet.css';
import { sosReasons } from './sos';
import './mapSos.css';

export type Rider = ResponseBody<'/api/v1/map/bikers'>['items'][number];

export function MapFrame({
  center,
  zoom = 10,
  height,
  children,
}: {
  center: [number, number];
  zoom?: number;
  height: number | string;
  children: ReactNode;
}) {
  return (
    <div className="relative isolate overflow-hidden rounded-xl border border-white/10">
      <MapContainer
        center={center}
        zoom={zoom}
        minZoom={3}
        maxBounds={[
          [-85, -180],
          [85, 180],
        ]}
        maxBoundsViscosity={1}
        scrollWheelZoom={false}
        style={{
          height,
          minHeight: 250,
          width: '100%',
        }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          noWrap
        />
        {children}
      </MapContainer>
    </div>
  );
}

export function RiderMarker({
  riders,
  focused = false,
  chatUrl,
}: {
  riders: Rider[];
  focused?: boolean;
  chatUrl?: string;
}) {
  const { user } = useAuth();
  const map = useMap();
  const markerRef = useRef<LeafletMarker>(null);
  const { lat, lng } = riders[0];
  useEffect(() => {
    if (focused) {
      map.setView([lat, lng], 13, { animate: false });
      markerRef.current?.openPopup();
    }
  }, [focused, map, lat, lng]);
  const first = riders[0];
  const symbol = riders.length === 1 ? first.bikeIcon : String(riders.length);
  const photo = riders.length === 1 ? first.avatarUrl : null;
  const hasSos = riders.some((rider) => rider.sos);
  const icon = useMemo(() => {
    const base = bikerMapIcon(symbol, photo);
    return hasSos ? divIcon({ ...base.options, className: 'map-rider-sos' }) : base;
  }, [symbol, photo, hasSos]);
  const title = riders.length === 1 ? first.nickname : t('Байкеров рядом: ') + riders.length;
  return (
    <Marker
      ref={markerRef}
      position={[first.lat, first.lng]}
      icon={icon}
      zIndexOffset={hasSos ? 2000 : focused ? 1000 : 0}
      title={hasSos ? 'SOS · ' + title : title}
      alt={hasSos ? 'SOS · ' + title : title}
    >
      <Popup maxHeight={230}>
        {riders.map((b) => (
          <div
            key={b.id}
            className="grid min-w-36 gap-1.5 border-b border-zinc-200 py-2 last:border-0"
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-900 text-lg"
              >
                <ProfileAvatar icon={b.bikeIcon} photo={b.avatarUrl} />
              </span>
              <strong className="text-base wrap-anywhere">{b.nickname}</strong>
            </div>
            {b.sos && <strong className="text-red-700">SOS · {t(sosReasons[b.sos.reason])}</strong>}
            <span>{b.isOnline ? 'Онлайн' : t('Был на карте за сутки')}</span>
            {b.bikeType && <span>{b.bikeType}</span>}
            {b.city && <span>{b.city}</span>}
            {b.id === user?.id ? (
              <strong>{t('Это вы')}</strong>
            ) : b.allowMapMessages === false ? (
              <span>{t('Новые чаты с карты отключены')}</span>
            ) : (
              <Link
                to={chatUrl ?? '/map?' + new URLSearchParams({ contact: b.id })}
                aria-label={(chatUrl ? t('Открыть чат с ') : t('Написать байкеру ')) + b.nickname}
                className="bg-accent hover:bg-accent-hover mt-1 inline-flex min-h-11 items-center justify-center rounded-lg px-4 font-semibold text-white! focus-visible:outline-2"
              >
                {chatUrl ? t('Открыть чат') : t('Написать байкеру')}
              </Link>
            )}
          </div>
        ))}
      </Popup>
    </Marker>
  );
}
