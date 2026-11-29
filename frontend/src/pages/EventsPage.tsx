import { useApiGet } from '@/hooks/useApiGet';
import { ApiError } from '@/lib/api';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Tabs } from '@/components/ui/Tabs';
import { RequestError } from '@/components/ui/RequestError';
import { EventCard } from '@/features/events/EventCard';
import { EventSubmission } from '@/features/events/EventSubmission';
import { useEvents } from '@/hooks/useEvents';
export function EventsPage() {
  const [params, setParams] = useSearchParams(),
    period = params.get('period') === 'past' ? 'past' : 'upcoming';
  const { events, loading, error, retry } = useEvents(period);

  return (
    <section className="mx-auto max-w-7xl px-4 py-8">
      <Helmet>
        <title>Мотособытия — La Moto</title>
      </Helmet>
      <h1 className="text-3xl font-bold">Мотособытия</h1>
      <EventSubmission />
      <Tabs
        active={period}
        onChange={(period) => setParams({ period })}
        tabs={[
          { id: 'upcoming', label: 'Предстоящие и текущие' },
          { id: 'past', label: 'Прошедшие' },
        ]}
      />
      {error ? (
        <RequestError message="Не удалось загрузить афишу." retry={retry} />
      ) : loading ? (
        <p role="status">Загружаем события…</p>
      ) : !events.length ? (
        <p className="my-8 text-zinc-400">В этом разделе пока нет событий.</p>
      ) : (
        <div className="my-6 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </section>
  );
}

export function EventDetailPage() {
  const { id } = useParams(),
    { data, error, loading, retry } = useApiGet('/api/v1/events/{id}', '', id);
  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/events" className="text-accent mb-4 inline-block">
        ← Все события
      </Link>
      {error instanceof ApiError && error.status === 404 ? (
        <h1>Событие недоступно</h1>
      ) : error ? (
        <RequestError message="Не удалось открыть событие." retry={retry} />
      ) : loading ? (
        <p role="status">Загружаем событие…</p>
      ) : (
        data && (
          <>
            <Helmet>
              <title>{data.title} — La Moto</title>
            </Helmet>
            <EventCard event={data} expanded />
          </>
        )
      )}
    </section>
  );
}
