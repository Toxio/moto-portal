import { lazy, Suspense, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Tabs } from '@/components/ui/Tabs';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { ListingCard } from '@/features/listings/ListingCard';
import { useListings, useListingFacets, type ListingQuery } from '@/hooks/useListings';
import { RequestError } from '@/components/ui/RequestError';
import { BIKE_CATEGORIES } from '@/lib/types';

const InteractiveBikeModel = lazy(() =>
  import('@/features/parts/InteractiveBikeModel').then((m) => ({
    default: m.InteractiveBikeModel,
  })),
);

const TABS = [
  { id: 'motorcycle', label: 'Мотоциклы' },
  { id: 'parts', label: 'Запчасти' },
  { id: 'gear', label: 'Экипировка' },
];

const CONDITIONS = [
  { value: 'new', label: 'Новое' },
  { value: 'used', label: 'Б/у' },
  { value: 'for-parts', label: 'На запчасти' },
] as const;
const CURRENCIES = ['UAH', 'EUR', 'USD'] as const;
const PAGE_SIZE = 3;

export function ListingsPage() {
  const [params, setParams] = useSearchParams();
  const tab =
    TABS.find((t) => t.id === params.get('tab'))?.id ??
    (params.has('part') ? 'parts' : 'motorcycle');
  function numberParam(key: string) {
    const value = params.get(key);
    return value ? Number(value) : undefined;
  }
  const minPrice = numberParam('minPrice');
  const maxPrice = numberParam('maxPrice');
  const hasPrice = minPrice !== undefined || maxPrice !== undefined;
  const requestedCurrency = hasPrice ? params.get('currency') : null;
  const priceCurrency = CURRENCIES.find((c) => c === requestedCurrency) ?? 'UAH';
  const query: ListingQuery = {
    type: tab === 'parts' ? 'part' : tab === 'gear' ? 'gear' : 'motorcycle',
    category: BIKE_CATEGORIES.find((c) => c.id === params.get('category'))?.id,
    condition: CONDITIONS.find((c) => c.value === params.get('condition'))?.value,
    currency: hasPrice ? priceCurrency : undefined,
    brand: params.get('brand') || undefined,
    model: params.get('model') || undefined,
    year: numberParam('year'),
    city: params.get('city') || undefined,
    partId: tab === 'parts' ? params.get('part') || undefined : undefined,
    minPrice,
    maxPrice,
    maxMileageKm: tab === 'motorcycle' ? numberParam('maxMileageKm') : undefined,
    limit: PAGE_SIZE,
    cursor: params.get('cursor') || undefined,
  };
  const { data, loading, error, retry } = useListings(query);
  const facets = useListingFacets();

  function updateParam(name: string, value: string | null) {
    const next = new URLSearchParams(params);
    next.delete('cursor');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    next.set('tab', tab);
    if (query.partId) next.set('part', query.partId);
    const form = new FormData(event.currentTarget);
    for (const [name, value] of form) {
      if (typeof value === 'string' && value.trim()) next.set(name, value.trim());
    }
    if (next.has('minPrice') || next.has('maxPrice')) next.set('currency', priceCurrency);
    if (
      next.has('minPrice') &&
      next.has('maxPrice') &&
      Number(next.get('minPrice')) > Number(next.get('maxPrice'))
    ) {
      const field = event.currentTarget.elements.namedItem('maxPrice') as HTMLInputElement;
      field.setCustomValidity('Максимальная цена должна быть не ниже минимальной');
      field.reportValidity();
      field.setCustomValidity('');
      return;
    }
    setParams(next);
  }

  return (
    <>
      <Helmet>
        <title>Объявления — La Moto</title>
      </Helmet>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold">Объявления</h1>
          <div className="flex flex-wrap items-center gap-4">
            <Link className="text-accent text-sm hover:underline" to="/search/dialog">
              Подобрать в диалоге
            </Link>
            <Link
              className="bg-accent hover:bg-accent-hover rounded-lg px-4 py-2 text-sm font-medium text-white"
              to="/listings/new"
            >
              + Добавить объявление
            </Link>
          </div>
        </div>

        <Tabs tabs={TABS} active={tab} onChange={(newTab) => setParams({ tab: newTab })} />

        {tab === 'parts' && (
          <div className="glass-panel mt-6 rounded-xl p-4 md:p-6">
            <h2 className="mb-4 text-lg font-semibold">Поиск по 3D-схеме</h2>
            <Suspense fallback={<Skeleton className="mx-auto h-56 max-w-2xl rounded-xl" />}>
              <InteractiveBikeModel
                activePart={query.partId}
                onPartSelect={(partId) => updateParam('part', partId)}
                linkToListings={false}
                viewerHeight={360}
                cameraZoom={1.1}
                className="mx-auto max-w-2xl"
              />
            </Suspense>
            {query.partId && (
              <div className="mt-4 flex justify-center">
                <Button variant="ghost" size="sm" onClick={() => updateParam('part', null)}>
                  Сбросить выбранную деталь
                </Button>
              </div>
            )}
          </div>
        )}

        <form
          key={params.toString()}
          onSubmit={applyFilters}
          className="glass-panel mt-5 rounded-xl p-4"
        >
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Select
              name="brand"
              aria-label="Марка"
              defaultValue={query.brand || ''}
              options={[
                { value: '', label: facets.loading ? 'Загружаем марки…' : 'Все марки' },
                ...Array.from(
                  new Set([...(facets.data?.brands ?? []), ...(query.brand ? [query.brand] : [])]),
                ).map((value) => ({ value, label: value })),
              ]}
            />
            <Input
              name="model"
              aria-label="Модель"
              maxLength={200}
              placeholder="Модель"
              defaultValue={query.model}
            />
            <Input
              name="year"
              aria-label="Год выпуска"
              type="number"
              min="1800"
              max="9999"
              placeholder="Год выпуска"
              defaultValue={query.year}
            />
            <Input
              name="city"
              aria-label="Город"
              placeholder="Город"
              maxLength={200}
              defaultValue={query.city}
            />
            {tab === 'motorcycle' && (
              <Select
                name="category"
                aria-label="Категория"
                defaultValue={query.category || ''}
                options={[
                  { value: '', label: 'Все категории' },
                  ...BIKE_CATEGORIES.filter((c) => c.id !== 'gear' && c.id !== 'parts').map(
                    (c) => ({ value: c.id, label: c.label }),
                  ),
                ]}
              />
            )}
            <Select
              name="condition"
              aria-label="Состояние"
              defaultValue={query.condition || ''}
              options={[{ value: '', label: 'Любое состояние' }, ...CONDITIONS]}
            />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <fieldset className="min-w-0 sm:col-span-2">
              <legend className="text-muted mb-1.5 text-sm">Цена, {priceCurrency}</legend>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  type="number"
                  name="minPrice"
                  placeholder="От"
                  aria-label={'Цена от, ' + priceCurrency}
                  min={0}
                  max={9999999999.99}
                  step={0.01}
                  defaultValue={query.minPrice}
                />
                <Input
                  type="number"
                  name="maxPrice"
                  placeholder="До"
                  aria-label={'Цена до, ' + priceCurrency}
                  min={0}
                  max={9999999999.99}
                  step={0.01}
                  defaultValue={query.maxPrice}
                />
              </div>
            </fieldset>
            {tab === 'motorcycle' && (
              <label className="min-w-0">
                <span className="text-muted mb-1.5 block text-sm">Пробег до, км</span>
                <Input
                  type="number"
                  name="maxMileageKm"
                  placeholder="Любой"
                  min={0}
                  max={9999999}
                  step={1}
                  defaultValue={query.maxMileageKm}
                />
              </label>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="submit" size="sm">
              Применить
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setParams({ tab })}>
              Сбросить
            </Button>
          </div>
        </form>
        {facets.error && (
          <RequestError message="Не удалось загрузить марки." retry={facets.retry} />
        )}

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {loading
            ? Array.from({ length: PAGE_SIZE }).map((_, i) => (
                <Skeleton key={i} className="aspect-[4/3]" />
              ))
            : data?.items.map((item) => <ListingCard key={item.id} listing={item} />)}
        </div>
        {error && (
          <RequestError
            message="Не удалось загрузить объявления. Проверьте фильтры или повторите попытку."
            retry={retry}
          />
        )}
        {data?.items.length === 0 && (
          <p className="text-muted mt-8 text-center">Объявления не найдены</p>
        )}
        {(query.cursor || data?.nextCursor) && (
          <div className="mt-6 flex justify-center gap-3">
            {query.cursor && (
              <Button variant="secondary" onClick={() => updateParam('cursor', null)}>
                На первую страницу
              </Button>
            )}
            {data?.nextCursor && (
              <Button onClick={() => updateParam('cursor', data.nextCursor)}>
                Следующая страница →
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
