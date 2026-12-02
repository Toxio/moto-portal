import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { RiderAvatar } from './RiderAvatar';
import { ListingThumbnail } from './ListingThumbnail';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { conversationUrl, inboxPage, messageDate } from './api';
import { isUnavailable, usePolling } from './usePolling';

export function Inbox({ userId }: { userId: string }) {
  const [cursor, setCursor] = useState('');
  return (
    <section className="glass-panel space-y-4 rounded-xl p-5 sm:p-6" aria-labelledby="inbox-title">
      <h2 className="text-xl font-semibold" id="inbox-title">
        Сообщения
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
                  className="focus-visible:outline-accent flex items-center gap-3 rounded-lg px-2 py-4 transition-colors hover:bg-white/5"
                >
                  {listing ? (
                    <ListingThumbnail listing={listing} />
                  ) : (
                    <RiderAvatar name={otherUser.nickname} />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="font-semibold wrap-anywhere">
                        {listing?.title ?? otherUser.nickname}
                      </span>
                      <time className="text-muted shrink-0 text-xs" dateTime={updatedAt}>
                        {messageDate.format(new Date(updatedAt))}
                      </time>
                    </div>
                    <p
                      className={
                        listing ? 'truncate text-sm text-zinc-300' : 'truncate text-sm text-sky-200'
                      }
                    >
                      {listing ? otherUser.nickname : 'Личный чат · Карта'}
                      {listing &&
                        listing.status !== 'published' &&
                        (listing.status === 'sold' ? ' · Продано' : ' · Снято с публикации')}
                    </p>
                    <p className="text-muted truncate text-sm">
                      {lastMessage
                        ? (lastMessage.senderId === userId ? 'Вы · ' : '') + lastMessage.text
                        : 'Сообщений пока нет'}
                    </p>
                  </div>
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
