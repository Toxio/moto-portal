import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import type { ResponseBody } from '@/lib/api';
import { useEffect, useMemo, useRef } from 'react';
import { t } from '@/lib/language';

type Place = ResponseBody<'/api/v1/map/places'>['items'][number];
export function PlaceMarker({ place }: { place: Place }) {
  const marker = useRef<L.Marker>(null);
  const icon = useMemo(() => {
    const glyph = document.createElement('span');
    glyph.className =
      'absolute left-1/2 top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white bg-zinc-900 text-sm shadow-md';
    glyph.textContent = place.icon;
    return L.divIcon({
      className: '',
      iconSize: [40, 40],
      iconAnchor: [20, 20],
      popupAnchor: [0, -12],
      html: glyph.outerHTML,
    });
  }, [place.icon]);
  useEffect(() => {
    const element = marker.current?.getElement();
    if (element) {
      element.title = place.title;
      element.setAttribute('aria-label', place.kindLabel + ' · ' + place.title);
    }
  }, [place.title, place.kindLabel, icon]);
  return (
    <Marker
      ref={marker}
      position={[place.lat, place.lng]}
      icon={icon}
      title={place.title}
      alt={place.kindLabel + ' · ' + place.title}
    >
      <Popup maxHeight={300} maxWidth={260}>
        <div className="grid min-w-36 gap-1.5 wrap-anywhere">
          <span className="text-xs text-zinc-600">
            {place.kindLabel}
            {place.paymentConfirmed && ' · ' + t('Партнёрское размещение')}
          </span>
          {place.imageUrl && (
            <img
              src={place.imageUrl}
              alt={place.title}
              className="max-h-32 w-full rounded-md bg-zinc-100 object-contain"
            />
          )}
          <strong className="text-base">{place.title}</strong>
          <span>{place.address}</span>
          {place.website && (
            <a
              href={place.website}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline"
            >
              {t('Открыть сайт')} ↗
            </a>
          )}
          {place.description && <span className="whitespace-pre-line">{place.description}</span>}
        </div>
      </Popup>
    </Marker>
  );
}
