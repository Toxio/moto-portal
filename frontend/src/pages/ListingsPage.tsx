import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { ListingBrandFilter } from '@/features/listings/ListingBrandFilter';
import { GearFields } from '@/features/listings/GearFields';
import {
  gearKinds,
  genderLabels,
  kindFrom,
  sizesFor,
  type Subtype,
  seasonLabels,
} from '@/features/listings/gearOptions';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { useListingPages, type ListingPage } from '@/hooks/useListingPages';
import { lazy, Suspense, useLayoutEffect, useState, type FormEvent } from 'react';
import {
  Link,
  useLocation,
  useNavigationType,
  useOutletContext,
  useSearchParams,
} from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Disclosure } from '@/components/ui/Disclosure';
import { Tabs } from '@/components/ui/Tabs';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { CatalogGrid, type CatalogItem, type CatalogAnchor } from '@/features/listings/CatalogGrid';
import { useBikeParts, type ListingQuery } from '@/hooks/useListings';
import { RequestError } from '@/components/ui/RequestError';
import { useApiGet } from '@/hooks/useApiGet';

const InteractiveBikeModel = lazy(() =>
  import('@/features/parts/InteractiveBikeModel').then((m) => ({
    default: m.InteractiveBikeModel,
  })),
);

const CURRENCIES = ['UAH', 'EUR', 'USD'] as const;
const PAGE_SIZE = 18;

const dealModes = () =>
  [
    { value: 'sale', label: t('Продажа') },
    { value: 'exchange', label: t('Обмен') },
    { value: 'free', label: t('Бесплатно') },
  ] as const;
const partKinds = () =>
  [
    { value: 'original', label: t('Оригинал') },
    { value: 'aftermarket', label: 'Аналог' },
  ] as const;
export function ListingsPage() {
  const language = useLanguage();
  const location = useLocation();
  const TABS = [
    { id: 'motorcycle', label: t('Мотоциклы') },
    { id: 'parts', label: t('Запчасти') },
    { id: 'gear', label: t('Экипировка') },
  ];

  const CONDITIONS = [
    { value: 'new', label: t('Новое') },
    { value: 'used', label: t('Б/у') },
    { value: 'for-parts', label: t('На запчасти') },
  ] as const;

  const types = useApiGet('/api/v1/motorcycle-types');
  const [params, setParams] = useSearchParams();
  const tab =
    TABS.find((t) => t.id === params.get('tab'))?.id ??
    (params.has('part') ? 'parts' : 'motorcycle');
  function numberParam(key: string) {
    const value = params.get(key);
    return value ? Number(value) : undefined;
  }
  const gear = tab === 'gear';
  const parts = tab === 'parts';
  const conditions = parts ? CONDITIONS.filter((c) => c.value !== 'for-parts') : CONDITIONS;
  const dealMode = parts
    ? dealModes().find((o) => o.value === params.get('dealMode'))?.value
    : undefined;
  const priced = !dealMode || dealMode === 'sale';
  const minPrice = priced ? numberParam('minPrice') : undefined;
  const maxPrice = priced ? numberParam('maxPrice') : undefined;
  const hasPrice = minPrice !== undefined || maxPrice !== undefined;
  const requestedCurrency = hasPrice ? params.get('currency') : null;
  const priceCurrency = CURRENCIES.find((c) => c === requestedCurrency) ?? 'UAH';
  const kind = gear ? kindFrom(params.get('gearKind')) : undefined;
  const gearConfig = kind && gearKinds[kind];
  const keyword = params.get('q')?.trim() || '';
  const [searchText, setSearchText] = useState(keyword);
  useLayoutEffect(() => setSearchText(keyword), [keyword, tab]);
  const exactYear =
    params.has('minYear') || params.has('maxYear') ? undefined : numberParam('year');
  const query: ListingQuery = {
    q: keyword || undefined,
    type: tab === 'parts' ? 'part' : tab === 'gear' ? 'gear' : 'motorcycle',
    category: parts ? undefined : params.get('category') || undefined,
    gearKind: kind,
    gearGender: gear
      ? (Object.keys(genderLabels) as (keyof typeof genderLabels)[]).find(
          (v) => v === params.get('gearGender'),
        )
      : undefined,
    gearSubtype: gearConfig
      ? (Object.keys(gearConfig.subtypes) as Subtype[]).find((v) => v === params.get('gearSubtype'))
      : undefined,
    gearSeason:
      gear && gearConfig?.season !== false
        ? (Object.keys(seasonLabels) as (keyof typeof seasonLabels)[]).find(
            (v) => v === params.get('gearSeason'),
          )
        : undefined,
    gearMaterial: gear ? params.get('gearMaterial') || undefined : undefined,
    gearSizes: gear
      ? sizesFor(kind).filter((v) => params.getAll('gearSizes').includes(v))
      : undefined,
    dealMode,
    partKind: parts
      ? partKinds().find((o) => o.value === params.get('partKind'))?.value
      : undefined,
    negotiable: parts && priced && params.get('negotiable') === 'true' ? true : undefined,
    condition: conditions.find((c) => c.value === params.get('condition'))?.value,
    currency: hasPrice ? priceCurrency : undefined,
    brand: params.get('brand') || undefined,
    model: parts || gear ? undefined : params.get('model') || undefined,
    minYear: tab === 'motorcycle' ? (numberParam('minYear') ?? exactYear) : undefined,
    maxYear: tab === 'motorcycle' ? (numberParam('maxYear') ?? exactYear) : undefined,
    city: params.get('city') || undefined,
    partId: tab === 'parts' ? params.get('part') || undefined : undefined,
    minPrice,
    maxPrice,
    maxMileageKm: tab === 'motorcycle' ? numberParam('maxMileageKm') : undefined,
    limit: PAGE_SIZE,
  };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (Array.isArray(value)) value.forEach((item) => search.append(key, item));
    else if (value !== undefined) search.set(key, String(value));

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
    if (keyword) next.set('q', keyword);
    const form = new FormData(event.currentTarget);
    for (const [name, value] of form) {
      if (typeof value === 'string' && value.trim()) next.append(name, value.trim());
    }
    if (!next.has('minPrice') && !next.has('maxPrice')) next.delete('currency');
    else if (!next.has('currency')) next.set('currency', priceCurrency);
    if (
      next.has('minPrice') &&
      next.has('maxPrice') &&
      Number(next.get('minPrice')) > Number(next.get('maxPrice'))
    ) {
      const field = event.currentTarget.elements.namedItem('maxPrice') as HTMLInputElement;
      field.setCustomValidity(t('Максимальная цена должна быть не ниже минимальной'));
      field.reportValidity();
      field.setCustomValidity('');
      return;
    }
    setParams(next);
  }

  return (
    <>
      <Helmet>
        <title>{t('Объявления — La Moto')}</title>
      </Helmet>

      <div className="mx-auto max-w-4xl px-4 py-5">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold">{t('Объявления')}</h1>
          <div className="flex flex-wrap items-center gap-4">
            <Link className="text-sm hover:underline" to="/profile/favorites">
              {t('Избранное')}
            </Link>
            <Link className="text-accent text-sm hover:underline" to="/search/dialog">
              {t('Подобрать в диалоге')}
            </Link>
            <Link
              className="bg-accent hover:bg-accent-hover rounded-lg px-4 py-2 text-sm font-medium text-white"
              to="/listings/new"
            >
              {t('+ Добавить объявление')}
            </Link>
          </div>
        </div>

        <Tabs
          tabs={TABS}
          active={tab}
          onChange={(newTab) => setParams(keyword ? { tab: newTab, q: keyword } : { tab: newTab })}
        />

        <form
          role="search"
          aria-label={t('Поиск в разделе')}
          className="mt-5 flex h-[2.875rem] items-stretch gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = String(new FormData(event.currentTarget).get('q') ?? '').trim();
            if (value !== keyword) updateParam('q', value);
          }}
        >
          <Input
            type="search"
            name="q"
            value={searchText}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setSearchText(value);
              if (keyword && !value.trim()) updateParam('q', null);
            }}
            maxLength={200}
            enterKeyHint="search"
            aria-label={t('Поиск в разделе')}
            placeholder={t('Поиск в разделе')}
          />
          <Button type="submit" size="sm">
            {t('Найти')}
          </Button>
        </form>

        {tab === 'parts' && (
          <Disclosure
            preferenceKey="la-moto-catalog-model"
            title={t('Поиск по 3D-схеме')}
            className="mt-3"
          >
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
                  {t('Сбросить выбранную деталь')}
                </Button>
              </div>
            )}
          </Disclosure>
        )}

        <Disclosure preferenceKey="la-moto-catalog-filters" title={t('Фильтры')} className="mt-3">
          <form
            key={location.key}
            onSubmit={applyFilters}
            className="[&_.select-control]:h-11 [&_input:not([role=combobox],[type=hidden],[type=checkbox])]:h-11 [&_input:not([role=combobox],[type=hidden],[type=checkbox])]:text-sm"
          >
            <div
              className={
                'grid items-end gap-3 sm:grid-cols-2 ' +
                (parts ? 'lg:grid-cols-3' : 'lg:grid-cols-4')
              }
            >
              {!gear && <ListingBrandFilter type={query.type} brand={query.brand} />}
              {parts ? (
                <PartFields query={query} />
              ) : gear ? (
                <GearFields fields={query} filter />
              ) : (
                <>
                  <Input
                    name="model"
                    aria-label="Модель"
                    maxLength={200}
                    placeholder="Модель"
                    defaultValue={query.model}
                  />
                  <YearRange query={query} />
                </>
              )}
              <Input
                name="city"
                aria-label={t('Город')}
                placeholder={t('Город')}
                maxLength={200}
                defaultValue={query.city}
              />
              {tab === 'motorcycle' && (
                <Select
                  key={String(types.loading)}
                  name="category"
                  aria-label={t('Категория')}
                  defaultValue={query.category || ''}
                  options={[
                    { value: '', label: t('Все категории') },
                    ...(types.data?.items ?? []).map((c) => ({ value: c.id, label: c.label })),
                  ]}
                />
              )}
              <Select
                name="condition"
                aria-label={t('Состояние')}
                defaultValue={query.condition || ''}
                options={[{ value: '', label: t('Любое состояние') }, ...conditions]}
              />

              {parts ? (
                <PartSaleFilters query={query} />
              ) : (
                <PriceRange query={query} priceCurrency={priceCurrency} />
              )}
              {tab === 'motorcycle' && (
                <label className="min-w-0">
                  <span className="text-muted mb-1.5 block text-sm">{t('Пробег до, км')}</span>
                  <Input
                    type="number"
                    name="maxMileageKm"
                    placeholder={t('Любой')}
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
                {t('Применить')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setParams({ tab })}>
                {t('Сбросить')}
              </Button>
            </div>
          </form>
        </Disclosure>
        <ListingResults
          key={location.key + language + search.toString()}
          query={search.toString()}
        />
      </div>
    </>
  );
}

// History entries with identical URLs can have different loaded pages and scroll positions.
const recentCatalogs = new Map<string, { page: ListingPage<CatalogItem>; anchor: CatalogAnchor }>();

function ListingResults({ query }: { query: string }) {
  const language = useLanguage();
  const key = useLocation().key + ':' + language + ':' + query;
  const navigation = useNavigationType();
  const previousPath = useOutletContext<string>();
  const [arrival] = useState(() => previousPath);
  const [saved] = useState(() => {
    const snapshot = recentCatalogs.get(key);
    if (navigation === 'POP' && snapshot && arrival === '/listings/' + snapshot.anchor.id)
      return snapshot;
  });
  useLayoutEffect(() => {
    if (!saved && arrival !== '/listings') window.scrollTo({ top: 0, behavior: 'instant' });
  }, [saved, arrival]);
  const { data, loading, error, retry, more } = useListingPages(
    '/api/v1/listings',
    query,
    saved?.page,
  );
  return (
    <>
      {loading && !data && (
        <div className="mt-8 grid gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      )}
      {data && (
        <p role="status" className="mt-4 text-sm text-zinc-300">
          {t('Найдено результатов:')} {data.total}
        </p>
      )}
      {!!data?.items.length && (
        <CatalogGrid
          items={data.items}
          total={data.total}
          anchor={saved?.anchor}
          onOpen={(anchor) => {
            recentCatalogs.delete(key);
            recentCatalogs.set(key, { page: data, anchor });
            if (recentCatalogs.size > 4) recentCatalogs.delete(recentCatalogs.keys().next().value!);
          }}
        />
      )}
      {error && (
        <RequestError
          message={t('Не удалось загрузить объявления. Проверьте фильтры или повторите попытку.')}
          retry={retry}
        />
      )}
      {data?.items.length === 0 && (
        <p className="text-muted mt-8 text-center">{t('Объявления не найдены')}</p>
      )}
      {data && <ListingProgress page={data} loading={loading} failed={!!error} more={more} />}
    </>
  );
}

function YearRange({ query }: { query: ListingQuery }) {
  const [from, setFrom] = useState(String(query.minYear ?? ''));
  const [to, setTo] = useState(String(query.maxYear ?? ''));
  const minimum = Number(from) >= 1800 && Number(from) <= 9999 ? Number(from) : 1800;
  const reversed = Number(to) >= 1800 && Number(to) < minimum;

  return (
    <fieldset className="min-w-0 sm:col-span-2">
      <legend className="text-muted mb-1.5 text-sm">{t('Год выпуска')}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="number"
          name="minYear"
          min={1800}
          max={9999}
          inputMode="numeric"
          placeholder={t('От')}
          aria-label={t('Год выпуска от')}
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Input
          type="number"
          name="maxYear"
          min={minimum}
          max={9999}
          inputMode="numeric"
          placeholder="До"
          aria-label={t('Год выпуска до')}
          value={to}
          onChange={(event) => setTo(event.target.value)}
          aria-invalid={reversed}
          aria-describedby={reversed ? 'year-range-error' : undefined}
          onInvalid={(event) => {
            if (reversed) {
              event.preventDefault();
              event.currentTarget.focus();
            }
          }}
        />
      </div>
      {reversed && (
        <p id="year-range-error" className="mt-1 text-sm text-red-400">
          {t('Конечный год должен быть не раньше начального.')}
        </p>
      )}
    </fieldset>
  );
}

function PriceRange({
  query,
  priceCurrency,
  parts = false,
}: {
  query: ListingQuery;
  priceCurrency: string;
  parts?: boolean;
}) {
  return (
    <fieldset className="min-w-0 sm:col-span-2">
      <legend className="text-muted mb-1.5 text-sm">
        {parts ? t('Цена за 1 шт.') : t('Цена')}, {priceCurrency}
      </legend>
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="number"
          name="minPrice"
          placeholder={t('От')}
          aria-label={t('Цена от, ') + priceCurrency}
          min={0}
          max={9999999999.99}
          step={0.01}
          defaultValue={query.minPrice}
        />
        <Input
          type="number"
          name="maxPrice"
          placeholder="До"
          aria-label={t('Цена до, ') + priceCurrency}
          min={0}
          max={9999999999.99}
          step={0.01}
          defaultValue={query.maxPrice}
        />
      </div>
    </fieldset>
  );
}

function PartFields({ query }: { query: ListingQuery }) {
  const parts = useBikeParts();
  return (
    <>
      <Select
        name="part"
        aria-label="Деталь"
        defaultValue={query.partId}
        options={[
          { value: '', label: t('Все детали') },
          ...(parts.data?.items ?? []).map((p) => ({ value: p.id, label: p.name })),
          ...(query.partId && !parts.data
            ? [{ value: query.partId, label: t('Выбранная деталь') }]
            : []),
        ]}
      />
      {parts.error && (
        <RequestError message={t('Не удалось загрузить детали.')} retry={parts.retry} />
      )}
      <Select
        name="partKind"
        aria-label={t('Тип запчасти')}
        defaultValue={query.partKind}
        options={[{ value: '', label: t('Любой тип запчасти') }, ...partKinds()]}
      />
    </>
  );
}

function PartSaleFilters({ query }: { query: ListingQuery }) {
  const [mode, setMode] = useState<string>(query.dealMode ?? '');
  const [currency, setCurrency] = useState<string>(query.currency ?? 'UAH');
  return (
    <>
      <Select
        name="dealMode"
        aria-label={t('Способ сделки')}
        value={mode}
        onChange={setMode}
        options={[{ value: '', label: t('Любой способ сделки') }, ...dealModes()]}
      />
      {(!mode || mode === 'sale') && (
        <>
          <PriceRange query={query} priceCurrency={currency} parts />
          <label>
            <span className="text-muted mb-1.5 block text-sm">{t('Валюта цены')}</span>
            <Select
              name="currency"
              aria-label={t('Валюта цены')}
              value={currency}
              onChange={setCurrency}
              options={CURRENCIES.map((value) => ({ value, label: value }))}
            />
          </label>
          <label className="col-span-full flex items-center gap-2 text-sm">
            <input
              className="accent-accent"
              type="checkbox"
              name="negotiable"
              value="true"
              defaultChecked={query.negotiable}
            />
            {t('Возможен торг')}
          </label>
        </>
      )}
    </>
  );
}
