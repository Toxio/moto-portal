import { Disclosure } from '@/components/ui/Disclosure';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { useApiGet } from '@/hooks/useApiGet';
import { t } from '@/lib/language';
import { formatDate, formatPrice, listingPrice } from '@/lib/utils';
import { ListingActions } from '@/features/saved/ListingActions';
import { useSelection } from '@/features/saved/selection';

export function FavoriteListingsPage() {
  const { saved, newDrops, markRead, refresh } = useSelection();
  useEffect(() => refresh(), [refresh]);
  const [params, setParams] = useSearchParams();
  const alerts = params.get('alerts') === '1';
  const cursor = params.get('cursor') || '';
  const query = new URLSearchParams();
  if (alerts) query.set('alerts', 'true');
  if (cursor) query.set('cursor', cursor);
  const { data, error, loading, retry } = useApiGet(
    '/api/v1/me/listing-favorites/items',
    query.toString(),
    undefined,
    true,
    JSON.stringify([query.toString(), ...saved]),
  );
  const [readError, setReadError] = useState(false);
  return (
    <section className="glass-panel min-w-0 space-y-4 rounded-xl p-4 sm:p-6">
      <h2 className="text-2xl font-bold">{t('Избранное')}</h2>
      <p className="text-sm text-zinc-300">
        {t('Здесь появится уведомление, когда цена сохранённого объявления снизится.')}
      </p>
      <Disclosure title={t('Фильтры')} preferenceKey="la-moto-favorites-filters">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            aria-pressed={!alerts}
            variant={alerts ? 'secondary' : 'primary'}
            className={alerts ? undefined : 'border border-transparent'}
            onClick={() => setParams({})}
          >
            {t('Все сохранённые')}
          </Button>
          <Button
            size="sm"
            aria-pressed={alerts}
            variant={alerts ? 'primary' : 'secondary'}
            className={alerts ? 'border border-transparent' : undefined}
            onClick={() => setParams({ alerts: '1' })}
          >
            {t('Снижения цены')}
            {newDrops > 0 ? ' · ' + newDrops : ''}
          </Button>
        </div>
      </Disclosure>
      {error && <RequestError message={t('Не удалось загрузить избранное.')} retry={retry} />}
      {loading && <p role="status">{t('Загрузка…')}</p>}
      {readError && <p role="alert">{t('Не удалось сохранить изменение. Попробуйте ещё раз.')}</p>}
      {data && !data.items.length && (
        <p className="rounded-xl border border-white/10 p-4 text-zinc-300">
          {t(alerts ? 'Новых снижений цены пока нет.' : 'Сохранённых объявлений пока нет.')}{' '}
          <Link className="underline" to="/listings">
            {t('В каталог')}
          </Link>
        </p>
      )}
      <ul className="divide-y divide-white/10">
        {data?.items.map((row) => (
          <li key={row.id} className="space-y-3 py-4">
            {row.available ? (
              <Link
                to={'/listings/' + encodeURIComponent(row.id)}
                className="flex items-center gap-3 hover:underline"
              >
                <img
                  src={row.imageUrl}
                  alt=""
                  loading="lazy"
                  className="size-16 shrink-0 rounded-lg bg-black/30 object-contain"
                />
                <div className="min-w-0">
                  <h3 className="font-semibold wrap-anywhere">{row.title}</h3>
                  <span>{listingPrice(row)}</span>
                </div>
              </Link>
            ) : (
              <p>{t('Объявление недоступно.')}</p>
            )}
            {row.notice && (
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
                <strong>{t('Цена снизилась')}</strong> · {formatDate(row.notice.date)}
                <p>
                  <s>{formatPrice(row.notice.from, row.notice.currency)}</s> →{' '}
                  {formatPrice(row.notice.to, row.notice.currency)}
                </p>
                {row.unread && (
                  <button
                    className="mt-1 min-h-9 underline"
                    onClick={() => {
                      setReadError(false);
                      void markRead(row.id, row.notice!.version).catch(() => setReadError(true));
                    }}
                  >
                    {t('Отметить прочитанным')}
                  </button>
                )}
              </div>
            )}
            <ListingActions id={row.id} type={row.available ? row.type : ''} />
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {cursor && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setParams(alerts ? { alerts: '1' } : {})}
          >
            {t('К началу')}
          </Button>
        )}
        {data?.nextCursor && (
          <Button
            size="sm"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.set('cursor', data.nextCursor!);
              setParams(next);
            }}
          >
            {t('Следующая страница →')}
          </Button>
        )}
      </div>
    </section>
  );
}
