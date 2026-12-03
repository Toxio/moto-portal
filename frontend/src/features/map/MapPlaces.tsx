import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import type { ResponseBody } from '@/lib/api';
import { useMemo } from 'react';
import { t } from '@/lib/language';

type Place = ResponseBody<'/api/v1/map/places'>['items'][number];
export function PlaceMarker({ place }: { place: Place }) {
  const icon = useMemo(() => {
    const glyph = document.createElement('span');
    glyph.className =
      'grid size-9 place-items-center rounded-lg border-2 border-white bg-zinc-900 text-xl shadow-lg';
    glyph.textContent = place.icon;
    return L.divIcon({
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -17],
      html: glyph.outerHTML,
    });
  }, [place.icon]);
  return (
    <Marker
      position={[place.lat, place.lng]}
      icon={icon}
      title={place.title}
      alt={place.kindLabel + ' · ' + place.title}
    >
      <Popup maxHeight={220}>
        <div className="grid min-w-36 gap-1.5 wrap-anywhere">
          <span className="text-xs text-zinc-600">
            {place.kindLabel}
            {place.paymentConfirmed && ' · ' + t('Партнёрское размещение')}
          </span>
          <strong className="text-base">{place.title}</strong>
          <span>{place.address}</span>
          {place.description && <span className="whitespace-pre-line">{place.description}</span>}
        </div>
      </Popup>
    </Marker>
  );
}
