import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useState } from 'react';
import { Form, Link, useLocation, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { RequestError } from '@/components/ui/RequestError';
import { ListingThumbnail } from '@/features/listings/ListingThumbnail';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { SearchInterpretation } from '@/features/listings/ListingAi';
import { useListingPages } from '@/hooks/useListingPages';

function aiSearchCandidate(query: string) {
  return (
    import.meta.env.VITE_AI_SEARCH_ENABLED === 'true' &&
    query.split(/\s+/).length >= 3 &&
    !/(?:форум|поді[яї]|событи|журнал)/iu.test(query)
  );
}

function Results({ query }: { query: string }) {
  const listings = useListingPages('/api/v1/search', new URLSearchParams({ q: query }).toString());
  const results = listings.data?.items ?? [];
  return (
    <>
      {listings.loading && !listings.data && (
        <p className="text-muted my-4 text-sm" role="status">
          {t('Ищем на портале…')}
        </p>
      )}
      {listings.error && (
        <RequestError
          message={t('Не удалось загрузить результаты поиска.')}
          retry={listings.retry}
        />
      )}
      {listings.data && (
        <p role="status" className="mb-3 text-sm text-zinc-300">
          {t('Найдено результатов:')} {listings.data.total + (listings.data.related?.length ?? 0)}
        </p>
      )}
      {!!listings.data?.related?.length && (
        <ul className="mb-4 space-y-2">
          {listings.data.related.map((r) => (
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
      {results.length > 0 && (
        <ul className="space-y-3">
          {results.map((r) => (
            <li key={r.type + '-' + r.id}>
              <Link className="block" to={r.url}>
                <Card className="flex items-center gap-2 sm:gap-3">
                  <div className="relative w-10 shrink-0 self-stretch">
                    <ListingThumbnail
                      imageUrl={r.imageUrl}
                      className="absolute inset-y-0 my-auto h-9 max-h-full w-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 title={r.title} className="truncate font-medium">
                      {r.title}
                    </h2>
                    <p className="text-muted truncate text-sm">{r.subtitle}</p>
                  </div>
                  <span className="text-accent text-xs">{t('Объявление')}</span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {listings.data && !listings.data.related?.length && results.length === 0 && (
        <p role="status" className="text-muted">
          {t('Ничего не найдено')}
        </p>
      )}
      {listings.data && (
        <ListingProgress
          page={listings.data}
          loading={listings.loading}
          failed={!!listings.error}
          more={listings.more}
        />
      )}
    </>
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
        maxLength={200}
        placeholder={t('Объявление, модель или событие')}
      />
      <Button type="submit">{t('Найти')}</Button>
    </Form>
  );
}

export function SearchPage() {
  useLanguage();
  const [params] = useSearchParams();
  const location = useLocation();
  const query = (params.get('q') ?? '').trim();
  return (
    <>
      <Helmet>
        <title>{query ? t('Поиск: ') + query : t('Поиск')} — La Moto</title>
      </Helmet>
      <div className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-4 text-2xl font-bold">{t('Поиск по порталу')}</h1>
        <SearchForm query={query} />
        {query.length > 200 ? (
          <p role="alert" className="text-muted">
            {t('Сократите запрос до 200 символов.')}
          </p>
        ) : (
          query &&
          (aiSearchCandidate(query) ? (
            <SearchInterpretation
              key={location.key}
              query={query}
              fallback={<Results query={query} />}
            />
          ) : (
            <Results key={location.key} query={query} />
          ))
        )}
      </div>
    </>
  );
}
