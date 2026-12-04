import { t, locale } from '@/lib/language';
import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { enableBadgeOnMessageNavigation } from '@/lib/pwa';
import { RecipientPicker } from './RecipientPicker';
import { RiderAvatar, RiderStatus } from './RiderAvatar';
import { ListingThumbnail } from './ListingThumbnail';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { RequestError } from '@/components/ui/RequestError';
import { conversationUrl, inboxPage, type InboxKind } from './api';
import { isUnavailable, usePolling } from './usePolling';

export function Inbox({ userId }: { userId: string }) {
  const [params, setParams] = useSearchParams();
  const kind = params.get('tab') === 'map' ? 'map' : 'listing';
  const composing = kind === 'map' && params.has('new');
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
          onClick={() => setParams(composing ? { tab: 'map' } : { tab: 'map', new: '1' })}
        >
          {composing ? t('Закрыть') : t('Новый чат')}
        </Button>
      </div>
      <Tabs
        tabs={[
          { id: 'listing', label: t('По объявлениям') },
          { id: 'map', label: t('Общение') },
        ]}
        active={kind}
        onChange={(id) => setParams(id === 'map' ? { tab: 'map' } : {})}
      />
      {composing && <RecipientPicker />}
      <ConversationList
        key={kind + ':' + cursor}
        kind={kind}
        cursor={cursor}
        userId={userId}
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

function ConversationList({
  kind,
  cursor,
  userId,
  changePage,
}: {
  kind: InboxKind;
  cursor: string;
  userId: string;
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
      const result = await inboxPage(kind, cursor, signal);
      if (!signal.aborted) setPage(result);
    },
    [kind, cursor],
  );
  const { error, refresh } = usePolling(read);
  if (isUnavailable(error))
    return <p role="alert">{t('Переписки недоступны для этого аккаунта.')}</p>;
  return (
    <>
      {!!error && <RequestError message={t('Не удалось обновить переписки.')} retry={refresh} />}
      {!page && !error && (
        <p className="text-muted" role="status">
          {t('Загружаем переписки…')}
        </p>
      )}
      {page &&
        (page.items.length ? (
          <ul className="divide-y divide-white/10">
            {page.items.map(({ id, listing, otherUser, lastMessage, updatedAt }) => (
              <li key={id}>
                <Link
                  to={conversationUrl(id)}
                  onClick={enableBadgeOnMessageNavigation}
                  className="focus-visible:outline-accent flex items-center gap-3 rounded-lg px-2 py-4 transition-colors hover:bg-white/5"
                >
                  {listing ? (
                    <ListingThumbnail listing={listing} />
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
                        listing ? 'truncate text-sm text-zinc-300' : 'truncate text-sm text-sky-200'
                      }
                    >
                      {listing && <span className="mr-2">{otherUser.nickname}</span>}
                      <RiderStatus online={otherUser.online} />
                      {listing &&
                        listing.status !== 'published' &&
                        (listing.status === 'sold' ? ' · Продано' : t(' · Снято с публикации'))}
                    </p>
                    <p className="text-muted truncate text-sm">
                      {lastMessage
                        ? (lastMessage.senderId === userId ? t('Вы · ') : '') + lastMessage.text
                        : t('Сообщений пока нет')}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            {cursor
              ? t('На этой странице переписок нет.')
              : kind === 'map'
                ? t('У вас пока нет личных чатов.')
                : t('У вас пока нет переписок по объявлениям.')}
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
