import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError } from '@/lib/api';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useState } from 'react';
import { RequestError } from '@/components/ui/RequestError';
import mountainRide from '@/assets/events/mountain-ride.webp';
import { EventAgendaItem, EventCard } from '@/features/events/EventCard';
import { EventSubmission } from '@/features/events/EventSubmission';
import { useEvents } from '@/hooks/useEvents';
export function EventsPage() {
  useLanguage();
  const [params, setParams] = useSearchParams(),
    period = params.get('period') === 'past' ? 'past' : 'upcoming';
  const [formOpen, setFormOpen] = useState(false);
  const { events, loading, error, retry } = useEvents(period);

  return (
    <section className="mx-auto max-w-7xl px-4 py-8">
      <Helmet>
        <title>{t('Мотособытия — La Moto')}</title>
      </Helmet>
      <header className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-zinc-900">
        <img
          src={mountainRide}
          fetchPriority="high"
          alt=""
          className="absolute inset-0 -z-20 h-full w-full object-cover object-[65%_center]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-r from-black/80 via-black/35 to-transparent"
        />
        <div className="flex min-h-52 flex-col items-start justify-end px-5 py-6 sm:min-h-64 sm:px-9 sm:py-8">
          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
            {t('Мотособытия')}
          </h1>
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
            {formOpen ? t('Свернуть форму') : t('Предложить событие')}
          </button>
        </div>
      </header>
      <div id="event-submission" hidden={!formOpen}>
        <EventSubmission />
      </div>
      <div
        role="group"
        aria-label={t('Период событий')}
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
            {value === 'upcoming' ? t('Предстоящие и текущие') : t('Прошедшие')}
          </button>
        ))}
      </div>
      {error ? (
        <RequestError message={t('Не удалось загрузить афишу.')} retry={retry} />
      ) : loading ? (
        <p role="status">{t('Загружаем события…')}</p>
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
            {period === 'past' ? t('Прошедших событий пока нет') : t('Ближайших событий пока нет')}
          </h2>
        </div>
      ) : (
        <ul className="my-5 divide-y divide-white/10 overflow-hidden rounded-xl border border-white/10 bg-zinc-900/65">
          {events.map((event) => (
            <li key={event.id}>
              <EventAgendaItem event={event} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function EventDetailPage() {
  useLanguage();
  const { id } = useParams(),
    { data, error, loading, retry } = useApiGet('/api/v1/events/{id}', '', id);
  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/events" className="text-accent mb-4 inline-block">
        {t('← Все события')}
      </Link>
      {error instanceof ApiError && error.status === 404 ? (
        <h1>{t('Событие недоступно')}</h1>
      ) : error ? (
        <RequestError message={t('Не удалось открыть событие.')} retry={retry} />
      ) : loading ? (
        <p role="status">{t('Загружаем событие…')}</p>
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
