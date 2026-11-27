import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { conversationUrl, inboxPage, messageDate } from './api';
import { isUnavailable, usePolling } from './usePolling';

export function Inbox({ userId }: { userId: string }) {
  const [cursor, setCursor] = useState('');
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#messages') section.current?.scrollIntoView();
  }, [hash]);
  return (
    <section
      id="messages"
      ref={section}
      className="glass-panel scroll-mt-20 space-y-4 rounded-xl p-5 sm:p-6"
      aria-labelledby="inbox-title"
    >
      <h2 className="text-xl font-semibold" id="inbox-title">
        Переписки
      </h2>
      <ConversationList key={cursor} cursor={cursor} userId={userId} changePage={setCursor} />
    </section>
  );
}

function ConversationList({
  cursor,
  userId,
  changePage,
}: {
  cursor: string;
  userId: string;
  changePage: (cursor: string) => void;
}) {
  const [page, setPage] = useState<Awaited<ReturnType<typeof inboxPage>>>();
  const read = useCallback(
    async (signal: AbortSignal) => {
      const result = await inboxPage(cursor, signal);
      if (!signal.aborted) setPage(result);
    },
    [cursor],
  );
  const { error, refresh } = usePolling(read);
  if (isUnavailable(error)) return <p role="alert">Переписки недоступны для этого аккаунта.</p>;
  return (
    <>
      {!!error && <RequestError message="Не удалось обновить переписки." retry={refresh} />}
      {!page && !error && (
        <p className="text-muted" role="status">
          Загружаем переписки…
        </p>
      )}
      {page &&
        (page.items.length ? (
          <ul className="divide-y divide-white/10">
            {page.items.map(({ id, listing, otherUser, lastMessage, updatedAt }) => (
              <li key={id}>
                <Link
                  to={conversationUrl(id)}
                  className="block space-y-1 rounded-lg px-2 py-3 hover:bg-white/5"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-semibold wrap-anywhere">{otherUser.nickname}</span>
                    <time className="text-muted shrink-0 text-xs" dateTime={updatedAt}>
                      {messageDate.format(new Date(updatedAt))}
                    </time>
                  </div>
                  <p className="truncate text-sm">{listing.title}</p>
                  <p className="text-muted truncate text-sm">
                    {lastMessage
                      ? (lastMessage.senderId === userId ? 'Вы · ' : '') + lastMessage.text
                      : 'Сообщений пока нет'}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            {cursor ? 'На этой странице переписок нет.' : 'У вас пока нет переписок.'}
          </p>
        ))}
      <div className="flex gap-2">
        {cursor && (
          <Button size="sm" variant="secondary" onClick={() => changePage('')}>
            К последним перепискам
          </Button>
        )}
        {page?.nextCursor && (
          <Button size="sm" variant="secondary" onClick={() => changePage(page.nextCursor!)}>
            Следующая страница →
          </Button>
        )}
      </div>
    </>
  );
}
