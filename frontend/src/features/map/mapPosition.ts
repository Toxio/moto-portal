import { t } from '@/lib/language';
export type Location = { lat: number; lng: number };
export type PublishedPosition = Location & { at: number };
export const positionInterval = 90_000;
export const mapOnlineWindow = 4 * 60_000;

// Allow for GPS latency so the second stationary sample renews the marker.
export function shouldPublish(last: PublishedPosition | null, point: Location, at: number) {
  return !last || point.lat !== last.lat || point.lng !== last.lng || at - last.at >= 150_000;
}

export function locate(): Promise<Location> {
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
