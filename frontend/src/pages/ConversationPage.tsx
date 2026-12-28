import { ConversationActions } from '@/features/messaging/ConversationActions';
import { track } from '@/lib/analytics';
import { useLanguage } from '@/hooks/useLanguage';
import { t, locale } from '@/lib/language';
import { Fragment, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { AccountRequired } from '@/features/auth/AccountRequired';
import { useAuth } from '@/features/auth/AuthContext';
import { conversationUrl, openConversation, sendMessage } from '@/features/messaging/api';
import { RiderAvatar, RiderStatus } from '@/features/messaging/RiderAvatar';
import { ListingThumbnail } from '@/features/listings/ListingThumbnail';
import { MessageContent } from '@/features/messaging/MessageContent';
import { MessageComposer } from '@/features/messaging/MessageComposer';
import { useConversation } from '@/features/messaging/useConversation';
import { isUnavailable } from '@/features/messaging/usePolling';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

export function ContactSellerPage() {
  useLanguage();
  const { id } = useParams();
  const { user } = useAuth();
  return (
    <AccountRequired message={t('Войдите, чтобы написать продавцу.')}>
      {user && id && <OpenConversation key={user.id + ':' + id} targetId={id} kind="listing" />}
    </AccountRequired>
  );
}

export function ContactRiderPage({ bikerId }: { bikerId: string }) {
  const { user } = useAuth();
  return (
    <AccountRequired message={t('Войдите, чтобы написать байкеру.')}>
      {user && <OpenConversation key={user.id + ':' + bikerId} targetId={bikerId} kind="map" />}
    </AccountRequired>
  );
}

function OpenConversation({ targetId, kind }: { targetId: string; kind: 'listing' | 'map' }) {
  const fromMap = kind === 'map';
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    openConversation(
      fromMap ? { bikerId: targetId } : { listingId: targetId },
      controller.signal,
    ).then(
      (chat) => {
        if (!controller.signal.aborted) void navigate(conversationUrl(chat.id), { replace: true });
      },
      (reason) => {
        if (!controller.signal.aborted) setError(reason);
      },
    );
    return () => controller.abort();
  }, [targetId, fromMap, attempt, navigate]);
  const unavailable = error instanceof ApiError && error.status === 404;
  const own = error instanceof ApiError && error.code === (fromMap ? 'OWN_PROFILE' : 'OWN_LISTING');
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">
        {fromMap ? t('Личный чат с байкером') : t('Переписка с продавцом')}
      </h1>
      {error instanceof ApiError && error.code === 'EXTERNAL_LISTING' ? (
        <p role="status">{t('У продавца этого объявления нет чата на портале.')}</p>
      ) : error instanceof ApiError && error.code === 'MAP_MESSAGES_DISABLED' ? (
        <p role="status">{error.message}</p>
      ) : own || unavailable ? (
        <p role="status">
          {fromMap
            ? own
              ? t('Это ваша отметка.')
              : t('Байкер уже скрыл отметку.')
            : own
              ? t('Это ваше объявление.')
              : t('Объявление уже недоступно.')}
        </p>
      ) : error ? (
        <RequestError
          message={t('Не удалось открыть переписку.')}
          retry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <p role="status">{t('Открываем переписку…')}</p>
      )}
      <Link
        className="text-accent text-sm hover:underline"
        to={fromMap ? '/map' : '/profile/messages'}
      >
        {fromMap ? t('Вернуться на карту') : t('Мои переписки')}
      </Link>
    </div>
  );
}

export function ConversationPage() {
  useLanguage();
  const { id } = useParams();
  const { user } = useAuth();
  return (
    <AccountRequired message={t('Войдите, чтобы открыть личную переписку.')}>
      {user && id && <Chat key={user.id + ':' + id} id={id} userId={user.id} />}
    </AccountRequired>
  );
}

function Chat({ id, userId }: { id: string; userId: string }) {
  const dayFormat = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });

  const {
    conversation,
    messages,
    olderCursor,
    olderError,
    loadingOlder,
    loadOlder,
    error,
    refresh,
    merge,
  } = useConversation(id);
  const backLink = (
    <Link className="text-accent w-fit text-sm hover:underline" to="/profile/messages">
      {t('← Мои переписки')}
    </Link>
  );
  const personal = conversation?.listing === null;
  return (
    <div className="space-y-4 md:flex md:h-full md:min-h-0 md:flex-col md:gap-3 md:space-y-0">
      <Helmet>
        <title>
          {personal ? t('Чат с ') + conversation.otherUser.nickname : t('Переписка')} — La Moto
        </title>
      </Helmet>
      {(!conversation || isUnavailable(error)) && backLink}
      {isUnavailable(error) ? (
        <p role="alert">{t('Переписка недоступна для этого аккаунта.')}</p>
      ) : (
        <>
          {!!error && (
            <RequestError message={t('Не удалось обновить переписку.')} retry={refresh} />
          )}
          {!conversation && !error && (
            <p className="text-muted" role="status">
              {t('Загружаем переписку…')}
            </p>
          )}
          {conversation && (
            <section
              className={cn(
                'glass-panel space-y-4 rounded-xl p-4 sm:p-6 md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-3 md:space-y-0 md:overflow-y-auto md:p-4',
                personal &&
                  'border-sky-300/20 bg-linear-to-br from-slate-900 via-zinc-900 to-zinc-900',
              )}
            >
              {backLink}
              {!conversation.listing ? (
                <header className="flex flex-wrap items-center gap-3 border-b border-sky-200/15 pb-4">
                  <RiderAvatar user={conversation.otherUser} />
                  <div className="min-w-0 flex-1">
                    <p className="mb-1 text-xs font-medium text-sky-200">{t('Личный чат')}</p>
                    <h2 className="text-xl font-semibold wrap-anywhere">
                      {conversation.otherUser.nickname}
                    </h2>
                    <RiderStatus online={conversation.otherUser.online} />
                  </div>
                  {conversation.onMap && (
                    <Link
                      to={'/map?' + new URLSearchParams({ rider: conversation.otherUser.id })}
                      state={{ conversationId: conversation.id }}
                      className="rounded-full border border-sky-200/25 px-3 py-2 text-sm text-sky-100 hover:bg-sky-200/10"
                    >
                      {t('Показать на карте')}
                    </Link>
                  )}
                </header>
              ) : (
                <header className="flex items-center gap-3 border-b border-white/10 pb-4">
                  <ListingThumbnail imageUrl={conversation.listing.imageUrl} />
                  <div className="min-w-0">
                    <h2 className="text-lg leading-tight font-semibold wrap-anywhere">
                      {conversation.listing.status === 'published' ? (
                        <Link
                          className="hover:underline"
                          to={'/listings/' + encodeURIComponent(conversation.listing.id)}
                        >
                          {conversation.listing.title}{' '}
                          <span aria-hidden="true" className="text-accent">
                            ↗
                          </span>
                        </Link>
                      ) : (
                        conversation.listing.title
                      )}
                    </h2>
                    <p className="mt-1 text-sm wrap-anywhere text-zinc-300">
                      {t('Переписка с ')}
                      {conversation.otherUser.nickname}
                    </p>
                    <RiderStatus online={conversation.otherUser.online} />
                    {conversation.listing.status !== 'published' && (
                      <p className="mt-1 text-xs text-zinc-400">
                        {conversation.listing.status === 'sold'
                          ? 'Продано'
                          : t('Снято с публикации')}
                      </p>
                    )}
                  </div>
                </header>
              )}
              <ConversationActions chat={conversation} refresh={refresh} />
              {olderCursor && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void loadOlder()}
                  disabled={loadingOlder}
                >
                  {loadingOlder ? t('Загружаем…') : t('Загрузить предыдущие сообщения')}
                </Button>
              )}
              {olderError && (
                <p role="alert" className="text-sm text-red-300">
                  {t('Не удалось загрузить предыдущие сообщения. Повторите попытку.')}
                </p>
              )}
              {messages.length ? (
                <div
                  className="flex max-h-[min(55dvh,32rem)] flex-col-reverse overflow-y-auto overscroll-contain rounded-lg bg-black/20 px-3 md:max-h-none md:min-h-12 md:flex-1"
                  role="log"
                  aria-label={t('История сообщений')}
                  aria-live="polite"
                >
                  <ol className="flex shrink-0 flex-col gap-3 py-3">
                    {messages.map((m, index) => {
                      const mine = m.senderId === userId;
                      const date = new Date(m.createdAt);
                      const firstOfDay =
                        index === 0 ||
                        date.toDateString() !==
                          new Date(messages[index - 1].createdAt).toDateString();
                      return (
                        <Fragment key={m.id}>
                          {firstOfDay && (
                            <li className="self-center py-1 text-xs text-zinc-400">
                              {dayFormat.format(date)}
                            </li>
                          )}
                          <li
                            className={cn(
                              'max-w-[85%] space-y-1 rounded-xl border px-3 py-2',
                              mine
                                ? cn(
                                    'self-end rounded-br-sm',
                                    personal
                                      ? 'border-sky-300/25 bg-sky-300/10'
                                      : 'border-accent/25 bg-accent/15',
                                  )
                                : 'bg-secondary self-start rounded-bl-sm border-white/10',
                            )}
                          >
                            <MessageContent
                              refresh={refresh}
                              chatId={id}
                              message={m}
                              mine={mine}
                              sender={mine ? t('Вы') : conversation.otherUser.nickname}
                              time={timeFormat.format(date)}
                              onChanged={(message) => {
                                merge([message]);
                                refresh();
                              }}
                            />
                          </li>
                        </Fragment>
                      );
                    })}
                  </ol>
                </div>
              ) : conversation.canSendMessages !== false ? (
                <p className="rounded-lg bg-black/20 px-4 py-4 text-center text-sm text-zinc-400 md:flex-1 md:content-center">
                  {conversation.listing
                    ? t('Начните переписку об этом объявлении.')
                    : t('Отправьте первое сообщение байкеру.')}
                </p>
              ) : null}
              <MessageComposer
                blocked={conversation.canSendMessages === false}
                send={(input) => sendMessage(id, input)}
                userId={userId}
                messages={messages}
                onSent={(message) => {
                  if (conversation.listing && message.sequence === 1)
                    track('seller_contacted', {
                      channel: 'chat',
                      listing_source: 'manual',
                      listing_id: conversation.listing.id,
                      listing_tier: conversation.listing.isPremium ? 'premium' : 'standard',
                    });
                  merge([message]);
                  refresh();
                }}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
