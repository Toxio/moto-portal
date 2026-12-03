import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import { categories, type Place, type PlaceKind } from './placeCategories';
import { t } from '@/lib/language';

const icons = new Map<PlaceKind, L.DivIcon>();
function placeIcon(kind: PlaceKind) {
  const cached = icons.get(kind);
  if (cached) return cached;
  const { color, icon } = categories[kind];
  const marker = L.divIcon({
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -15],
    html:
      '<span class="grid size-8 place-items-center rounded-lg border-2 border-white text-base shadow-lg ' +
      color +
      '">' +
      icon +
      '</span>',
  });
  icons.set(kind, marker);
  return marker;
}
export function PlaceMarker({ place }: { place: Place }) {
  const label = t(categories[place.kind].label);
  return (
    <Marker
      position={[place.lat, place.lng]}
      icon={placeIcon(place.kind)}
      title={place.title}
      alt={label + ' · ' + place.title}
    >
      <Popup maxHeight={220}>
        <div className="grid min-w-36 gap-1.5 wrap-anywhere">
          <span className="text-xs text-zinc-600">
            {label}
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
