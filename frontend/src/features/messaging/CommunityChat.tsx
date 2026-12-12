import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { requestJson, type ResponseBody } from '@/lib/api';
import { locale, t } from '@/lib/language';
import { MessageComposer } from './MessageComposer';
import { usePolling } from './usePolling';

import { roomMessagesPath, roomNames, type CommunityRoom } from './communityRooms';
type Page = ResponseBody<typeof roomMessagesPath>;
type Message = Page['items'][number];

export function CommunityChat({ userId, room }: { userId: string; room: CommunityRoom }) {
  const [before, setBefore] = useState<number>();
  return (
    <section className="glass-panel space-y-4 rounded-xl p-5 sm:p-6">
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
  const list = useRef<HTMLUListElement>(null);
  const follow = useRef(true);
  const read = useCallback(
    async (signal: AbortSignal) => {
      const next = await requestJson<Page>(before ? path + '?before=' + before : path, { signal });
      if (!signal.aborted) setPage(next);
    },
    [before, path],
  );
  const { error, refresh } = usePolling(read);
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
            className="max-h-[50dvh] space-y-3 overflow-y-auto"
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
                <p className="wrap-anywhere whitespace-pre-wrap">{m.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t('Сообщений пока нет')}</p>
        ))}
      {before ? (
        <Button size="sm" onClick={() => changePage()}>
          {t('К последним сообщениям')}
        </Button>
      ) : (
        <MessageComposer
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
            setPage((old) =>
              old && !old.items.some((m) => m.id === message.id)
                ? { ...old, items: [...old.items, message] }
                : old,
            );
            refresh();
          }}
        />
      )}
    </>
  );
}
