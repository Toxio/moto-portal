import L from 'leaflet';
import { adminBikeIcon, bikeIconImage } from '@/features/auth/bikeIcons';

const icons = new Map<string, L.DivIcon>();
export function bikerMapIcon(symbol: string, avatarUrl?: string | null) {
  const cached = icons.get(symbol);
  if (!avatarUrl && cached) return cached;
  const badge = document.createElement('span');
  const isAdminBadge = symbol === adminBikeIcon && !avatarUrl;
  badge.className = isAdminBadge
    ? 'block size-14 drop-shadow-md'
    : 'grid size-9 place-items-center rounded-full border-2 border-white bg-zinc-900 text-white text-xl shadow-lg';
  const src = avatarUrl || bikeIconImage(symbol);
  if (src) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.className = avatarUrl ? 'size-full rounded-full object-cover' : 'size-full object-contain';
    badge.append(img);
  } else badge.textContent = symbol;
  const icon = L.divIcon({
    html: badge.outerHTML,
    className: '',
    iconSize: isAdminBadge ? [56, 56] : [36, 36],
    iconAnchor: isAdminBadge ? [28, 55] : [18, 18],
    popupAnchor: isAdminBadge ? [0, -55] : [0, 0],
  });
  if (!avatarUrl) icons.set(symbol, icon);
  return icon;
}
export function getRegionCenter(region: string): [number, number] {
  if (region === 'Львов и область') return [49.8397, 24.0297];
  if (region === 'Одесса и область') return [46.4825, 30.7233];
  if (region === 'Все регионы' || region === 'Другой регион') return [49, 28];
  return [50.4501, 30.5234];
}
