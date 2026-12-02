import { useApiGet } from '@/hooks/useApiGet';
import { ApiError } from '@/lib/api';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useState } from 'react';
import { RequestError } from '@/components/ui/RequestError';
import { EventCard } from '@/features/events/EventCard';
import { EventSubmission } from '@/features/events/EventSubmission';
import { useEvents } from '@/hooks/useEvents';
export function EventsPage() {
  const [params, setParams] = useSearchParams(),
    period = params.get('period') === 'past' ? 'past' : 'upcoming';
  const [formOpen, setFormOpen] = useState(false);
  const { events, loading, error, retry } = useEvents(period);

  return (
    <section className="mx-auto max-w-7xl px-4 py-8">
      <Helmet>
        <title>Мотособытия — La Moto</title>
      </Helmet>
      <header className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-zinc-900">
        <img
          src="/categories/sport.jpg"
          alt=""
          className="absolute inset-y-0 right-0 -z-20 h-full w-2/3 object-cover object-[50%_53%] sm:w-3/5"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-r from-zinc-950 from-20% via-zinc-950/85 via-50% to-zinc-950/15"
        />
        <div className="px-5 py-7 sm:px-9 sm:py-10">
          <h1 className="text-4xl font-bold text-white sm:text-5xl">Мотособытия</h1>
          <button
            type="button"
            aria-expanded={formOpen}
            aria-controls="event-submission"
            onClick={() => setFormOpen(!formOpen)}
            className="bg-accent mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white hover:brightness-110"
          >
            <span aria-hidden="true" className="text-xl leading-none">
              {formOpen ? '−' : '+'}
            </span>
            {formOpen ? 'Свернуть форму' : 'Предложить событие'}
          </button>
        </div>
      </header>
      <div id="event-submission" hidden={!formOpen}>
        <EventSubmission />
      </div>
      <div
        role="group"
        aria-label="Период событий"
        className="mt-6 flex gap-5 border-b border-white/10 sm:gap-8"
      >
        {(['upcoming', 'past'] as const).map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={period === value}
            onClick={() => setParams({ period: value })}
            className={
              'min-h-12 border-b-2 px-1 text-sm font-semibold ' +
              (period === value
                ? 'border-accent text-white'
                : 'border-transparent text-zinc-400 hover:text-white')
            }
          >
            {value === 'upcoming' ? 'Предстоящие и текущие' : 'Прошедшие'}
          </button>
        ))}
      </div>
      {error ? (
        <RequestError message="Не удалось загрузить афишу." retry={retry} />
      ) : loading ? (
        <p role="status">Загружаем события…</p>
      ) : !events.length ? (
        <div className="my-6 flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-zinc-900/60 px-5 py-9 text-center">
          <svg
            aria-hidden="true"
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            className="text-zinc-400"
          >
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M7 3v4m10-4v4M3 11h18m-12 5h6" />
          </svg>
          <h2 className="text-xl font-semibold text-zinc-200">
            {period === 'past' ? 'Прошедших событий пока нет' : 'Ближайших событий пока нет'}
          </h2>
        </div>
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
