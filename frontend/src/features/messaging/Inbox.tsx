import { cn } from '@/lib/utils';
import { t, locale } from '@/lib/language';
import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { enableBadgeOnMessageNavigation } from '@/lib/pwa';
import { RecipientPicker } from './RecipientPicker';
import { RiderAvatar, RiderStatus } from './RiderAvatar';
import { ListingThumbnail } from '@/features/listings/ListingThumbnail';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { conversationUrl, inboxPage } from './api';
import { isUnavailable, usePolling } from './usePolling';

import type { InboxUnreadEvent } from './inboxUnread';
import { CommunityChat } from './CommunityChat';

import { isCommunityRoom, roomNames } from './communityRooms';

export function Inbox({ userId }: { userId: string }) {
  const [params, setParams] = useSearchParams();
  const room = params.get('room');
  if (isCommunityRoom(room))
    return <CommunityChat key={room + userId} userId={userId} room={room} />;
  const composing = params.has('new');
  const cursor = params.get('cursor') ?? '';
  return (
    <section className="glass-panel space-y-4 rounded-xl p-5 sm:p-6" aria-labelledby="inbox-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold" id="inbox-title">
          {t('Сообщения')}
        </h2>
        <Button
          size="sm"
          aria-expanded={composing}
          onClick={() =>
            setParams((previous) => {
              const query = new URLSearchParams(previous);
              if (composing) query.delete('new');
              else query.set('new', '1');
              return query;
            })
          }
        >
          {composing ? t('Закрыть') : t('Новый чат')}
        </Button>
      </div>
      <div className="grid gap-2">
        {Object.entries(roomNames).map(([id, name]) => (
          <Link
            key={id}
            to={'?room=' + id}
            className="hover:border-accent/60 flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-3"
          >
            <span className="font-semibold">{t(name)}</span>
            <span aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
      <ConversationList
        key={cursor}
        cursor={cursor}
        userId={userId}
        composing={composing}
        changePage={(next) => {
          const query = new URLSearchParams(params);
          if (next) query.set('cursor', next);
          else query.delete('cursor');
          setParams(query);
        }}
      />
    </section>
  );
}

function UnreadBadge({ count = 0 }: { count?: number }) {
  if (!count) return null;
  return (
    <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-white px-1.5 text-xs leading-5 font-bold text-red-800">
      <span className="sr-only">{t('Непрочитанных сообщений')} </span>
      {count}
    </span>
  );
}

function ConversationList({
  cursor,
  userId,
  composing,
  changePage,
}: {
  cursor: string;
  userId: string;
  composing: boolean;
  changePage: (cursor: string) => void;
}) {
  const messageDate = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  const [page, setPage] = useState<Awaited<ReturnType<typeof inboxPage>>>();
  const read = useCallback(
    async (signal: AbortSignal) => {
      const result = await inboxPage(cursor, signal);
      if (signal.aborted) return;
      setPage(result);
      window.dispatchEvent(
        new CustomEvent<InboxUnreadEvent>('la-moto:inbox-unread', {
          detail: { userId, count: result.unread.listing + result.unread.map },
        }),
      );
      return JSON.stringify(result);
    },
    [cursor, userId],
  );
  const { error, refresh } = usePolling(read, 5000, 30000);
  if (isUnavailable(error))
    return <p role="alert">{t('Переписки недоступны для этого аккаунта.')}</p>;
  return (
    <>
      {composing && <RecipientPicker />}
      {!!error && <RequestError message={t('Не удалось обновить переписки.')} retry={refresh} />}
      {!page && !error && (
        <p className="text-muted" role="status">
          {t('Загружаем переписки…')}
        </p>
      )}
      {page &&
        (page.items.length ? (
          <ul className="divide-y divide-white/10">
            {page.items.map(
              ({ id, listing, otherUser, lastMessage, updatedAt, unreadCount = 0 }) => (
                <li key={id}>
                  <Link
                    to={conversationUrl(id)}
                    onClick={enableBadgeOnMessageNavigation}
                    className={cn(
                      'focus-visible:outline-accent flex items-center gap-3 rounded-lg px-2 py-4 transition-colors hover:bg-white/5',
                      unreadCount > 0 && 'bg-accent/10 shadow-[inset_3px_0_0_var(--color-accent)]',
                    )}
                  >
                    {listing ? (
                      <ListingThumbnail imageUrl={listing.imageUrl} />
                    ) : (
                      <RiderAvatar user={otherUser} />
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
                          listing
                            ? 'truncate text-sm text-zinc-300'
                            : 'truncate text-sm text-sky-200'
                        }
                      >
                        {listing && <span className="mr-2">{otherUser.nickname}</span>}
                        <RiderStatus online={otherUser.online} />
                        {listing &&
                          listing.status !== 'published' &&
                          (listing.status === 'sold' ? ' · Продано' : t(' · Снято с публикации'))}
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            'truncate text-sm',
                            unreadCount > 0 ? 'font-semibold text-white' : 'text-muted',
                          )}
                        >
                          {lastMessage
                            ? (lastMessage.senderId === userId ? t('Вы · ') : '') +
                              (lastMessage.deletedAt
                                ? t('Сообщение удалено')
                                : lastMessage.exchange
                                  ? t('Предложение обмена') + ' · ' + lastMessage.exchange.title
                                  : lastMessage.text)
                            : t('Сообщений пока нет')}
                        </p>
                        <UnreadBadge count={unreadCount} />
                      </div>
                    </div>
                  </Link>
                </li>
              ),
            )}
          </ul>
        ) : (
          <p className="text-muted">
            {cursor ? t('На этой странице переписок нет.') : t('У вас пока нет переписок.')}
          </p>
        ))}
      <div className="flex flex-wrap gap-2">
        {cursor && (
          <Button size="sm" variant="secondary" onClick={() => changePage('')}>
            {t('К последним перепискам')}
          </Button>
        )}
        {page?.nextCursor && (
          <Button size="sm" variant="secondary" onClick={() => changePage(page.nextCursor!)}>
            {t('Следующая страница →')}
          </Button>
        )}
      </div>
    </>
  );
}
