import { t, locale } from '@/lib/language';
import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { Card } from '@/components/ui/Card';

import { resolveEventZone } from './event-time';

type Event = ResponseBody<'/api/v1/events'>['items'][number];
function eventSchedule(event: Event, timeZone: string) {
  const format = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
  const start = new Date(event.date),
    end = new Date(event.endDate);
  return typeof format.formatRange === 'function'
    ? format.formatRange(start, end)
    : format.format(start) + ' – ' + format.format(end);
}
export function EventAgendaItem({ event }: { event: Event }) {
  const zone = resolveEventZone(event.timezone);
  const timeZone = zone ?? 'UTC';
  const start = new Date(event.date);
  const local = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(start);

  return (
    <Link
      to={'/events/' + encodeURIComponent(event.id)}
      className="group flex items-center gap-3 p-3 transition-colors hover:bg-white/5 focus-visible:outline-offset-[-3px] sm:gap-6 sm:p-5"
    >
      <time
        dateTime={event.date}
        aria-label={local({ dateStyle: 'full' })}
        className="flex w-12 shrink-0 flex-col items-center border-r border-white/15 pr-3 sm:w-20 sm:pr-5"
      >
        <span className="text-[11px] font-semibold tracking-wider text-red-400 uppercase">
          {local({ month: 'short' })}
        </span>
        <b className="text-2xl leading-tight tabular-nums sm:text-4xl">
          {local({ day: '2-digit' })}
        </b>
      </time>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-tight font-bold wrap-anywhere sm:text-2xl">{event.title}</h2>
        <p className="mt-1 text-sm wrap-anywhere text-zinc-300">
          {event.city} · {event.location}
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          {eventSchedule(event, timeZone)} ({zone ? event.timezone : 'UTC'})
        </p>
      </div>
      {event.imageUrl && (
        <img
          src={event.imageUrl}
          alt=""
          loading="lazy"
          className="aspect-video w-20 shrink-0 rounded-md bg-black/40 object-contain sm:w-40"
        />
      )}
      <span
        aria-hidden="true"
        className="hidden text-xl text-zinc-400 group-hover:text-white sm:block"
      >
        →
      </span>
    </Link>
  );
}

export function EventCard({ event, expanded = false }: { event: Event; expanded?: boolean }) {
  const zone = resolveEventZone(event.timezone);
  const timeZone = zone ?? 'UTC';
  const start = new Date(event.date);
  const dayFormat = new Intl.DateTimeFormat(locale, { day: '2-digit', timeZone });
  const monthFormat = new Intl.DateTimeFormat(locale, { month: 'short', timeZone });
  const url = '/events/' + encodeURIComponent(event.id);
  const cover = event.imageUrl && (
    <img
      src={event.imageUrl}
      alt={expanded ? t('Обложка события «') + event.title + '»' : ''}
      loading="lazy"
      className={
        expanded
          ? 'mx-auto h-auto max-h-[70svh] w-auto max-w-full object-scale-down'
          : 'home-promo-cover aspect-video w-full object-scale-down'
      }
    />
  );
  return (
    <Card className="min-w-0 overflow-hidden p-0">
      {expanded && cover ? (
        <a
          className="block"
          href={event.imageUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={t('Открыть обложку в полном размере')}
        >
          {cover}
        </a>
      ) : (
        cover
      )}
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          <time
            aria-hidden="true"
            dateTime={event.date}
            className="grid min-w-14 shrink-0 justify-items-center rounded-lg border border-red-400/25 bg-red-400/10 px-2 py-1.5 text-red-200"
          >
            <b className="text-2xl leading-tight">{dayFormat.format(start)}</b>
            <span className="text-xs">{monthFormat.format(start)}</span>
          </time>
          <div className="min-w-0">
            {expanded ? (
              <h1 className="text-2xl font-bold wrap-anywhere">{event.title}</h1>
            ) : (
              <h3 className="text-xl font-semibold wrap-anywhere">
                <Link to={url} className="hover:underline">
                  {event.title}
                </Link>
              </h3>
            )}
            <p className="mt-1 wrap-anywhere text-zinc-300">
              {event.city} · {event.location}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-zinc-300">
          {eventSchedule(event, timeZone)}{' '}
          <span className="text-zinc-400">({zone ? event.timezone : 'UTC'})</span>
        </p>
        {expanded ? (
          <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
            <p className="wrap-anywhere whitespace-pre-wrap">{event.description}</p>
            {event.sourceUrl && (
              <a
                href={event.sourceUrl}
                rel="noopener noreferrer"
                target="_blank"
                className="bg-secondary inline-block rounded-lg px-4 py-2 text-sm font-medium hover:underline"
              >
                {t('Сайт организатора ↗')}
              </a>
            )}
            {!!event.gallery.length && (
              <section>
                <h2 className="mb-2 font-semibold">{t('Фотографии')}</h2>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {event.gallery.map((src, i) => (
                    <a key={i} href={src} target="_blank" rel="noreferrer">
                      <img
                        src={src}
                        alt={t('Открыть фото ') + (i + 1)}
                        loading="lazy"
                        className="aspect-square w-full rounded-lg object-scale-down"
                      />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <Link
            className="text-accent mt-4 inline-block text-sm font-medium hover:underline"
            to={url}
          >
            {t('Подробнее →')}
          </Link>
        )}
      </div>
    </Card>
  );
}
