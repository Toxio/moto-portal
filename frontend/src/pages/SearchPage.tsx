import { Form, Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { RequestError } from '@/components/ui/RequestError';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';

const TYPE_LABELS = {
  listing: 'Объявление',
  event: 'Событие',
  journal: 'Журнал',
  forum: 'Форум',
};

function Results({ query, cursor }: { query: string; cursor: string | null }) {
  const { listings, otherResults } = useGlobalSearch(query, cursor);
  const results = [...(listings.data?.items ?? []), ...otherResults];
  return (
    <>
      {listings.loading && (
        <p className="text-muted my-4 text-sm" role="status">
          Ищем объявления…
        </p>
      )}
      {listings.error && (
        <RequestError message="Не удалось загрузить объявления." retry={listings.retry} />
      )}
      {listings.data && !cursor && !listings.data.nextCursor && results.length > 0 && (
        <p className="text-muted mb-3 text-sm" role="status">
          Найдено результатов: {results.length}
        </p>
      )}
      {results.length > 0 && (
        <ul className="space-y-3">
          {results.map((r) => (
            <li key={r.type + '-' + r.id}>
              <Link className="block" to={r.url}>
                <Card className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-medium">{r.title}</h2>
                    <p className="text-muted text-sm">{r.subtitle}</p>
                  </div>
                  <span className="text-accent text-xs">
                    {TYPE_LABELS[r.type]}
                    {r.type !== 'listing' && ' · демо'}
                  </span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {listings.data && results.length === 0 && (
        <p role="status" className="text-muted">
          Ничего не найдено
        </p>
      )}
      <nav aria-label="Страницы результатов" className="mt-6 flex justify-between text-sm">
        {cursor && (
          <Link
            className="text-accent hover:underline"
            to={{ search: new URLSearchParams({ q: query }).toString() }}
          >
            К первым результатам
          </Link>
        )}
        {listings.data?.nextCursor && (
          <Link
            className="text-accent ml-auto hover:underline"
            to={{
              search: new URLSearchParams({
                q: query,
                cursor: listings.data.nextCursor,
              }).toString(),
            }}
          >
            Следующая страница →
          </Link>
        )}
      </nav>
    </>
  );
}

export function SearchPage() {
  const [params] = useSearchParams();
  const query = (params.get('q') ?? '').trim();
  const dialogLink = query
    ? '/search/dialog?' + new URLSearchParams({ q: query }).toString()
    : '/search/dialog';
  return (
    <>
      <Helmet>
        <title>{query ? 'Поиск: ' + query : 'Поиск'} — La Moto</title>
      </Helmet>
      <div className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-4 text-2xl font-bold">Поиск по порталу</h1>
        <Form
          key={query}
          action="/search"
          method="get"
          role="search"
          aria-label="Поиск по порталу"
          className="mb-3 flex items-center gap-2"
        >
          <Input
            aria-label="Поисковый запрос"
            name="q"
            type="search"
            defaultValue={query}
            required
            maxLength={200}
            placeholder="Модель, запчасть или событие"
          />
          <Button type="submit">Найти</Button>
        </Form>
        <Link className="text-accent mb-6 inline-block text-sm hover:underline" to={dialogLink}>
          Подобрать объявление в диалоге →
        </Link>
        {query.length > 200 ? (
          <p role="alert" className="text-muted">
            Сократите запрос до 200 символов.
          </p>
        ) : (
          query && <Results query={query} cursor={params.get('cursor')} />
        )}
      </div>
    </>
  );
}
