import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { requestJson, type ResponseBody } from '@/lib/api';
import { locale, t } from '@/lib/language';
import { MessageComposer } from './MessageComposer';
import { onCommunityMessage } from './chatLive';
import { usePolling } from './usePolling';

import { roomMessagesPath, roomNames, type CommunityRoom } from './communityRooms';
type Page = ResponseBody<typeof roomMessagesPath>;
type Message = Page['items'][number];

function mergeMessages(page: Page, incoming: Message[]): Page {
  if (!incoming.length) return page;
  const byId = new Map(page.items.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  const items = [...byId.values()].sort((a, b) => a.id - b.id);
  return { items: items.slice(-50), hasOlder: page.hasOlder || items.length > 50 };
}

export function CommunityChat({ userId, room }: { userId: string; room: CommunityRoom }) {
  const [before, setBefore] = useState<number>();
  return (
    <section className="glass-panel space-y-4 rounded-xl p-5 sm:p-6 md:flex md:h-full md:min-h-0 md:flex-col md:gap-3 md:space-y-0 md:overflow-y-auto md:p-4">
      <Link to="/profile/messages" className="text-accent text-sm hover:underline">
        ← {t('Сообщения')}
      </Link>
      <div>
        <h2 className="text-xl font-semibold">{t(roomNames[room])}</h2>
        <p className="text-muted text-sm">{t('Сообщения видны всем участникам портала.')}</p>
      </div>
      <RoomHistory
        key={before ?? 'latest'}
        path={roomMessagesPath.replace('{room}', room)}
        before={before}
        changePage={setBefore}
        userId={userId}
      />
    </section>
  );
}

function RoomHistory({
  path,
  before,
  changePage,
  userId,
}: {
  path: string;
  before?: number;
  changePage: (before?: number) => void;
  userId: string;
}) {
  const [page, setPage] = useState<Page>();
  const [expandedPhoto, setExpandedPhoto] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  const follow = useRef(true);
  const duringRead = useRef<Message[] | null>(null);
  const append = useCallback((message: Message) => {
    duringRead.current?.push(message);
    setPage((old) => old && mergeMessages(old, [message]));
  }, []);
  useEffect(() => (before ? undefined : onCommunityMessage(append)), [append, before]);
  const read = useCallback(
    async (signal: AbortSignal) => {
      const arrivals: Message[] = [];
      duringRead.current = arrivals;
      try {
        const next = await requestJson<Page>(before ? path + '?before=' + before : path, {
          signal,
        });
        if (!signal.aborted) setPage(mergeMessages(next, arrivals));
        return String(next.items.at(-1)?.id ?? 0);
      } finally {
        if (duringRead.current === arrivals) duringRead.current = null;
      }
    },
    [before, path],
  );
  const { error, refresh } = usePolling(read, 5000, 60000, 'community');
  const lastId = page?.items.at(-1)?.id;
  useLayoutEffect(() => {
    if (list.current && follow.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lastId]);
  return (
    <>
      {error ? (
        <RequestError message={t('Не удалось обновить переписки.')} retry={refresh} />
      ) : null}
      {!page && !error && <p role="status">{t('Загружаем переписки…')}</p>}
      {page?.hasOlder && (
        <Button size="sm" variant="secondary" onClick={() => changePage(page.items[0].id)}>
          {t('Предыдущие сообщения')}
        </Button>
      )}
      {page &&
        (page.items.length ? (
          <ul
            ref={list}
            className="max-h-[50dvh] space-y-3 overflow-y-auto md:max-h-none md:min-h-12 md:flex-1 md:overscroll-contain"
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {page.items.map((m) => (
              <li
                key={m.id}
                className={
                  'rounded-lg px-3 py-2 ' + (m.senderId === userId ? 'bg-accent/10' : 'bg-white/5')
                }
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <strong className="text-sm wrap-anywhere">{m.sender.nickname}</strong>
                  <time className="text-muted text-xs" dateTime={m.createdAt}>
                    {new Date(m.createdAt).toLocaleString(locale, {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
                {m.photo && (
                  <a
                    href={path + '/' + m.id + '/photo/full'}
                    onClick={(event) => {
                      if (
                        event.ctrlKey ||
                        event.metaKey ||
                        event.shiftKey ||
                        event.altKey ||
                        !window.HTMLDialogElement?.prototype.showModal
                      )
                        return;
                      event.preventDefault();
                      setExpandedPhoto(event.currentTarget.href);
                    }}
                    aria-haspopup="dialog"
                    aria-label={t('Открыть фото на весь экран')}
                    className="mt-1 block w-fit max-w-full cursor-zoom-in"
                  >
                    <img
                      src={path + '/' + m.id + '/photo/thumb'}
                      alt={t('Фото в чате')}
                      loading="lazy"
                      width={m.photo.width}
                      height={m.photo.height}
                      className="max-h-48 w-auto max-w-full rounded-lg object-contain"
                    />
                  </a>
                )}
                {m.text && <p className="wrap-anywhere whitespace-pre-wrap">{m.text}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted md:flex-1 md:content-center md:text-center">
            {t('Сообщений пока нет')}
          </p>
        ))}
      {expandedPhoto && (
        <PhotoViewer
          src={expandedPhoto}
          title={t('Фото в чате')}
          onClose={() => setExpandedPhoto(undefined)}
        />
      )}
      {before ? (
        <Button size="sm" onClick={() => changePage()}>
          {t('К последним сообщениям')}
        </Button>
      ) : (
        <MessageComposer
          community
          blocked={false}
          userId={userId}
          messages={page?.items ?? []}
          send={(input) =>
            requestJson<Message>(path, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(input),
            })
          }
          onSent={(message) => {
            follow.current = true;
            append(message);
          }}
        />
      )}
    </>
  );
}
