import { t } from '@/lib/language';
import { RequestError } from '@/components/ui/RequestError';
import { useMapBikers } from '@/hooks/useMapBikers';
import { MapFrame, RiderMarker } from './MapFrame';

export function FocusedRiderMap({ riderId, chatUrl }: { riderId: string; chatUrl?: string }) {
  const { data, error, refresh } = useMapBikers(
    new URLSearchParams({ riderId, mode: 'all' }).toString(),
  );
  if (error)
    return <RequestError message={t('Не удалось загрузить отметку райдера.')} retry={refresh} />;
  if (!data) return <p role="status">{t('Ищем отметку райдера…')}</p>;
  const rider = data.items.find((item) => item.id === riderId);
  if (!rider)
    return (
      <p role="status" className="glass-panel rounded-xl p-4 text-zinc-300">
        {t('Позиция райдера сейчас недоступна.')}
      </p>
    );

  return (
    <section aria-label={t('Отметка ') + rider.nickname} className="space-y-3">
      <div>
        <h2 className="text-xl font-semibold">{rider.nickname}</h2>
        <p className="text-sm text-zinc-400">
          {rider.isOnline ? 'Онлайн' : t('Последняя отметка за сутки')}
          {t(' · приблизительная позиция')}
        </p>
      </div>
      <MapFrame center={[rider.lat, rider.lng]} zoom={13} height="min(58svh, 500px)">
        <RiderMarker riders={[rider]} focused chatUrl={chatUrl} />
      </MapFrame>
    </section>
  );
}
