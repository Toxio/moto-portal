import { Disclosure } from '@/components/ui/Disclosure';
import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate } from 'react-router-dom';
import { RequestError } from '@/components/ui/RequestError';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, getJson, type ResponseBody } from '@/lib/api';
import { t } from '@/lib/language';
import { listingPrice, formatMileage } from '@/lib/utils';
import { groups } from '@/features/listings/motorcycleFields';
import { useSelection } from '@/features/saved/selection';

type Bike = ResponseBody<'/api/v1/listings/{id}'>;
export function CompareListingsPage() {
  const { compared, toggleCompare } = useSelection();
  const navigate = useNavigate();
  function removeBike(id: string) {
    toggleCompare(id);
    if (compared.length === 1) navigate('/listings', { replace: true });
  }
  const [rows, setRows] = useState<Record<string, Bike | null>>({});
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [different, setDifferent] = useState(false);
  const types = useApiGet('/api/v1/motorcycle-types');
  const brands = useApiGet('/api/v1/motorcycle-brands');
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    Promise.all(
      compared.map(async (id) => {
        try {
          const row = await getJson('/api/v1/listings/{id}', controller.signal, '', id);
          return [id, row.type === 'motorcycle' ? row : null] as const;
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) return [id, null] as const;
          throw err;
        }
      }),
    ).then(
      (items) => {
        if (!controller.signal.aborted) setRows(Object.fromEntries(items));
      },
      () => {
        if (!controller.signal.aborted) setError(true);
      },
    );
    return () => controller.abort();
  }, [compared, attempt]);
  const bikes = compared.map((id) => rows[id]);
  const fields: [string, (b: Bike) => string | number | undefined][] = [
    ['Цена', listingPrice],
    ['Марка', (b) => brands.data?.options?.find((o) => o.value === b.brand)?.label ?? b.brand],
    ['Модель', (b) => b.model],
    [
      'Тип мотоцикла',
      (b) => types.data?.items.find((v) => v.id === b.category)?.label ?? b.category,
    ],
    ['Год выпуска', (b) => b.year],
    ['Пробег', (b) => (b.mileageKm == null ? undefined : formatMileage(b.mileageKm))],
    ['Объём, см³', (b) => b.motorcycle?.engine],
    [
      'Состояние',
      (b) => t(b.condition === 'new' ? 'Новое' : b.condition === 'used' ? 'Б/у' : 'На запчасти'),
    ],
    ...Object.entries(groups).map(
      ([key, [label]]) =>
        [
          label,
          (b: Bike) => {
            const value = b.motorcycle?.[key as keyof typeof groups];
            return Array.isArray(value) ? [...value].sort().map(t).join(', ') : value && t(value);
          },
        ] as [string, (b: Bike) => string | undefined],
    ),
    ['Город', (b) => b.city],
  ];
  const specs = fields
    .map(([label, read]) => ({ label, values: bikes.map((b) => (b ? String(read(b) ?? '') : '')) }))
    .filter(
      ({ values }) =>
        values.some(Boolean) &&
        (!different ||
          bikes.filter(Boolean).length < 2 ||
          new Set(values.filter((_, idx) => bikes[idx])).size > 1),
    );
  return (
    <section className="mx-auto max-w-5xl space-y-5 px-4 py-8">
      <Helmet>
        <title>{t('Сравнение мотоциклов')} — La Moto</title>
      </Helmet>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('Сравнение мотоциклов')}</h1>
        <Link to="/listings" className="text-sm underline">
          {t('В каталог')}
        </Link>
      </div>
      {error && (
        <RequestError
          message={t('Не удалось загрузить характеристики.')}
          retry={() => setAttempt((n) => n + 1)}
        />
      )}
      {!compared.length ? (
        <p className="glass-panel rounded-xl p-5">
          {t('Выберите до трёх мотоциклов в каталоге для сравнения.')}
        </p>
      ) : (
        <>
          {bikes.filter(Boolean).length > 1 && (
            <Disclosure title={t('Фильтры')} preferenceKey="la-moto-compare-filters">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-red-600"
                  checked={different}
                  onChange={(e) => setDifferent(e.target.checked)}
                />
                {t('Только различия')}
              </label>
            </Disclosure>
          )}
          <table className="glass-panel w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-xl text-left text-sm">
            <caption className="sr-only">{t('Сравнение мотоциклов')}</caption>
            <thead>
              <tr>
                {compared.map((id, i) => (
                  <th
                    key={id}
                    scope="col"
                    className="border-r border-white/10 p-2 align-top wrap-anywhere last:border-r-0 sm:p-4"
                  >
                    <button
                      type="button"
                      className="mb-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-lg border border-red-400/40 bg-red-500/10 px-1 text-xs font-semibold text-red-300 hover:bg-red-500/20 focus-visible:outline-white sm:gap-2 sm:text-sm"
                      aria-label={t('Убрать из сравнения') + ' — ' + (bikes[i]?.title || i + 1)}
                      onClick={() => removeBike(id)}
                    >
                      <span aria-hidden="true" className="text-xl leading-none">
                        ×
                      </span>
                      <span className="md:hidden">{t('Убрать')}</span>
                      <span className="hidden md:inline">{t('Убрать из сравнения')}</span>
                    </button>
                    {bikes[i] ? (
                      <Link to={'/listings/' + encodeURIComponent(id)} className="hover:underline">
                        <img
                          className="mb-2 aspect-[4/3] w-full rounded-md bg-black/25 object-contain sm:max-h-40"
                          src={bikes[i]!.imageUrl}
                          alt=""
                        />
                        {bikes[i]!.title}
                      </Link>
                    ) : rows[id] === null ? (
                      t('Объявление недоступно.')
                    ) : !error ? (
                      t('Загрузка…')
                    ) : (
                      '—'
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            {specs.map(({ label, values }) => (
              <tbody key={label}>
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={compared.length}
                    className="border-t border-white/10 bg-white/5 px-2 py-1.5 font-normal text-zinc-300 sm:px-4"
                  >
                    {t(label)}
                  </th>
                </tr>
                <tr>
                  {values.map((v, i) => (
                    <td
                      key={compared[i]}
                      className="border-r border-white/10 px-2 py-2 align-top font-medium wrap-anywhere last:border-r-0 sm:px-4"
                    >
                      {v || '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            ))}
          </table>
          {different && bikes.filter(Boolean).length > 1 && !specs.length && (
            <p>{t('Характеристики совпадают.')}</p>
          )}
        </>
      )}
    </section>
  );
}
