import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { Card } from '@/components/ui/Card';

type Event = ResponseBody<'/api/v1/events'>['items'][number];
export function EventCard({ event, expanded = false }: { event: Event; expanded?: boolean }) {
  const start = new Date(event.date),
    end = new Date(event.endDate);
  const dateFormat = new Intl.DateTimeFormat('ru', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: event.timezone,
  });
  const dayFormat = new Intl.DateTimeFormat('ru', { day: '2-digit', timeZone: event.timezone });
  const monthFormat = new Intl.DateTimeFormat('ru', { month: 'short', timeZone: event.timezone });
  const url = '/events/' + encodeURIComponent(event.id);
  const cover = event.imageUrl && (
    <img
      src={event.imageUrl}
      alt={expanded ? 'Обложка события «' + event.title + '»' : ''}
      loading="lazy"
      className={
        expanded
          ? 'mx-auto h-auto max-h-[70svh] w-auto max-w-full object-scale-down'
          : 'aspect-video w-full object-scale-down'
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
          aria-label="Открыть обложку в полном размере"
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
          {dateFormat.formatRange(start, end)}{' '}
          <span className="text-zinc-400">({event.timezone})</span>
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
                Сайт организатора ↗
              </a>
            )}
            {!!event.gallery.length && (
              <section>
                <h2 className="mb-2 font-semibold">Фотографии</h2>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {event.gallery.map((src, i) => (
                    <a key={i} href={src} target="_blank" rel="noreferrer">
                      <img
                        src={src}
                        alt={'Открыть фото ' + (i + 1)}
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
            Подробнее →
          </Link>
        )}
      </div>
    </Card>
  );
}
