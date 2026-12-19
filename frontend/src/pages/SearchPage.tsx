import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useState } from 'react';
import { Form, Link, useLocation, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { RequestError } from '@/components/ui/RequestError';
import { ListingCard, type ListingCardData } from '@/features/listings/ListingCard';
import { ListingCardExposure } from '@/features/listings/ListingCardExposure';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { useListingPages, needsCurrency } from '@/hooks/useListingPages';

type PageControls = Pick<
  ReturnType<typeof useListingPages>,
  'loading' | 'error' | 'retry' | 'more'
>;

function ResultList({
  page,
  items,
  controls,
}: {
  page: ReturnType<typeof useListingPages>['data'];
  items: ListingCardData[];
  controls: PageControls;
}) {
  const { search } = useLocation();
  const related = page?.related ?? [];
  return (
    <>
      {controls.loading && !page && (
        <p className="text-muted my-4 text-sm" role="status">
          {t('Ищем на портале…')}
        </p>
      )}
      {controls.error && (
        <RequestError
          message={t('Не удалось загрузить результаты поиска.')}
          retry={controls.retry}
        />
      )}
      {page?.aiRateLimited && (
        <p role="status" className="mb-3 text-sm text-zinc-300">
          {t(
            'Вы достигли лимита AI-поиска. Попробуйте снова через 15 минут. Обычный поиск продолжает работать. Сократите запрос до ключевых слов, например «колодки Yamaha».',
          )}
        </p>
      )}
      {page?.aiUnavailable && (
        <p role="status" className="mb-3 text-sm text-zinc-300">
          {t('AI-поиск временно недоступен. Попробуйте указать марку, модель или название товара.')}
        </p>
      )}
      {page && (
        <p role="status" className="mb-3 text-sm text-zinc-300">
          {t('Найдено результатов:')} {page.total + related.length}
        </p>
      )}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((listing) => (
            <li key={listing.id}>
              <ListingCardExposure listing={listing} placement="search">
                <ListingCard listing={listing} portalSearch={search} />
              </ListingCardExposure>
            </li>
          ))}
        </ul>
      )}
      {page && (
        <ListingProgress
          page={page}
          loading={controls.loading}
          failed={!!controls.error}
          more={controls.more}
        />
      )}
      {related.length > 0 && (
        <ul className="my-4 space-y-2">
          {related.map((r) => (
            <li key={r.url}>
              <Link to={r.url}>
                <Card>
                  <span className="text-accent text-xs">{t(r.type)}</span>
                  <h2>{r.title}</h2>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {page && !page.total && !related.length && (
        <p role="status" className="text-muted">
          {t('Ничего не найдено')}
        </p>
      )}
    </>
  );
}

function CatalogMatches({ filters }: { filters: URLSearchParams }) {
  const listings = useListingPages('/api/v1/listings', filters.toString());
  return <ResultList page={listings.data} items={listings.data?.items ?? []} controls={listings} />;
}

function InterpretedResults({ catalogQuery }: { catalogQuery: string }) {
  const [url, setUrl] = useSearchParams();
  const filters = new URLSearchParams(catalogQuery);
  const currency = url.get('currency') ?? '';
  if (!['UAH', 'USD', 'EUR'].includes(currency))
    return (
      <div>
        <p>{t('В какой валюте указан бюджет?')}</p>
        <div className="my-3 flex gap-4">
          {['UAH', 'USD', 'EUR'].map((unit) => (
            <Button
              key={unit}
              variant="secondary"
              onClick={() => {
                const next = new URLSearchParams(url);
                next.set('currency', unit);
                setUrl(next);
              }}
            >
              {unit}
            </Button>
          ))}
        </div>
      </div>
    );
  filters.set('currency', currency);
  const tab = filters.get('tab');
  filters.delete('tab');
  filters.set('type', tab === 'parts' ? 'part' : tab === 'gear' ? 'gear' : 'motorcycle');
  const part = filters.get('part');
  if (part) {
    filters.set('partId', part);
    filters.delete('part');
  }
  return <CatalogMatches key={filters.toString()} filters={filters} />;
}

function Results({ query }: { query: string }) {
  const listings = useListingPages(
    '/api/v1/search',
    new URLSearchParams({ q: query, view: 'cards' }).toString(),
  );
  if (listings.data?.catalogQuery && needsCurrency(listings.data.catalogQuery))
    return <InterpretedResults catalogQuery={listings.data.catalogQuery} />;
  return (
    <ResultList
      page={listings.data}
      items={listings.data?.items.flatMap((item) => (item.card ? [item.card] : [])) ?? []}
      controls={listings}
    />
  );
}

function SearchForm({ query }: { query: string }) {
  const { key } = useLocation();
  const [submittedLocation, setSubmittedLocation] = useState(key);
  const [draft, setDraft] = useState(query);
  if (submittedLocation !== key) {
    setSubmittedLocation(key);
    setDraft(query);
  }
  return (
    <Form
      action="/search"
      method="get"
      role="search"
      aria-label={t('Поиск по порталу')}
      className="mb-3 flex items-stretch gap-2"
    >
      <Input
        aria-label={t('Поисковый запрос')}
        name="q"
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        required
        maxLength={1000}
        placeholder={t('Объявление, модель или событие')}
      />
      <Button type="submit">{t('Найти')}</Button>
    </Form>
  );
}

export function SearchPage() {
  useLanguage();
  const [params] = useSearchParams();

  const query = (params.get('q') ?? '').trim();
  return (
    <>
      <Helmet>
        <title>{query ? t('Поиск: ') + query : t('Поиск')} — La Moto</title>
      </Helmet>
      <div className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-4 text-2xl font-bold">{t('Поиск по порталу')}</h1>
        <SearchForm query={query} />
        {query.length > 1000 ? (
          <p role="alert" className="text-muted">
            {t('Сократите запрос до 1000 символов.')}
          </p>
        ) : (
          query && <Results key={query} query={query} />
        )}
      </div>
    </>
  );
}
