import L from 'leaflet';

const icons = new Map<string, L.DivIcon>();
export function bikerMapIcon(symbol: string) {
  const cached = icons.get(symbol);
  if (cached) return cached;
  const badge = document.createElement('span');
  badge.className =
    'grid size-9 place-items-center rounded-full border-2 border-white bg-zinc-900 text-white text-xl shadow-lg';
  badge.textContent = symbol;
  const icon = L.divIcon({
    html: badge.outerHTML,
    className: '',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
  icons.set(symbol, icon);
  return icon;
}
export function getRegionCenter(region: string): [number, number] {
  if (region === 'Львов и область') return [49.8397, 24.0297];
  if (region === 'Одесса и область') return [46.4825, 30.7233];
  if (region === 'Все регионы' || region === 'Другой регион') return [49, 28];
  return [50.4501, 30.5234];
}
