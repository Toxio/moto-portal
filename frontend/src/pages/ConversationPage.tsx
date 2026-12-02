import { Fragment, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { AccountRequired } from '@/features/auth/AccountRequired';
import { useAuth } from '@/features/auth/AuthContext';
import { conversationUrl, openConversation } from '@/features/messaging/api';
import { ListingThumbnail } from '@/features/messaging/ListingThumbnail';
import { MessageComposer } from '@/features/messaging/MessageComposer';
import { useConversation } from '@/features/messaging/useConversation';
import { isUnavailable } from '@/features/messaging/usePolling';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

const dayFormat = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });

export function ContactSellerPage() {
  const { id } = useParams();
  const { user } = useAuth();
  return (
    <AccountRequired message="Войдите, чтобы написать продавцу.">
      {user && id && <OpenConversation key={user.id + ':' + id} listingId={id} />}
    </AccountRequired>
  );
}

function OpenConversation({ listingId }: { listingId: string }) {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    openConversation(listingId, controller.signal).then(
      (chat) => {
        if (!controller.signal.aborted) void navigate(conversationUrl(chat.id), { replace: true });
      },
      (reason) => {
        if (!controller.signal.aborted) setError(reason);
      },
    );
    return () => controller.abort();
  }, [listingId, attempt, navigate]);
  const unavailable = error instanceof ApiError && error.status === 404;
  const own = error instanceof ApiError && error.code === 'OWN_LISTING';
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">Переписка с продавцом</h1>
      {own || unavailable ? (
        <p role="status">{own ? 'Это ваше объявление.' : 'Объявление уже недоступно.'}</p>
      ) : error ? (
        <RequestError
          message="Не удалось открыть переписку."
          retry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <p role="status">Открываем переписку…</p>
      )}
      <Link className="text-accent text-sm hover:underline" to="/profile/messages">
        Мои переписки
      </Link>
    </div>
  );
}

export function ConversationPage() {
  const { id } = useParams();
  const { user } = useAuth();
  return (
    <AccountRequired message="Войдите, чтобы открыть личную переписку.">
      {user && id && <Chat key={user.id + ':' + id} id={id} userId={user.id} />}
    </AccountRequired>
  );
}

function Chat({ id, userId }: { id: string; userId: string }) {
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
  return (
    <div className="space-y-4">
      <Helmet>
        <title>Переписка — La Moto</title>
      </Helmet>
      <Link className="text-accent text-sm hover:underline" to="/profile/messages">
        ← Мои переписки
      </Link>
      {isUnavailable(error) ? (
        <p role="alert">Переписка недоступна для этого аккаунта.</p>
      ) : (
        <>
          {!!error && <RequestError message="Не удалось обновить переписку." retry={refresh} />}
          {!conversation && !error && (
            <p className="text-muted" role="status">
              Загружаем переписку…
            </p>
          )}
          {conversation && (
            <section className="glass-panel space-y-4 rounded-xl p-4 sm:p-6">
              <header className="flex items-center gap-3 border-b border-white/10 pb-4">
                <ListingThumbnail listing={conversation.listing} />
                <div className="min-w-0">
                  <h2 className="text-lg leading-tight font-semibold wrap-anywhere">
                    {conversation.listing?.status === 'published' ? (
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
                      (conversation.listing?.title ?? conversation.otherUser.nickname)
                    )}
                  </h2>
                  <p className="mt-1 text-sm text-zinc-300">
                    {conversation.listing
                      ? 'Переписка с ' + conversation.otherUser.nickname
                      : 'Личная переписка · Карта'}
                  </p>
                  {conversation.listing && conversation.listing.status !== 'published' && (
                    <p className="mt-1 text-xs text-zinc-400">
                      {conversation.listing?.status === 'sold' ? 'Продано' : 'Снято с публикации'}
                    </p>
                  )}
                </div>
              </header>
              {olderCursor && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void loadOlder()}
                  disabled={loadingOlder}
                >
                  {loadingOlder ? 'Загружаем…' : 'Загрузить предыдущие сообщения'}
                </Button>
              )}
              {olderError && (
                <p role="alert" className="text-sm text-red-300">
                  Не удалось загрузить предыдущие сообщения. Повторите попытку.
                </p>
              )}
              {messages.length ? (
                <div
                  className="flex max-h-[min(55dvh,32rem)] flex-col-reverse overflow-y-auto overscroll-contain rounded-lg bg-black/20 px-3"
                  role="log"
                  aria-label="История сообщений"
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
                                ? 'border-accent/25 bg-accent/15 self-end rounded-br-sm'
                                : 'bg-secondary self-start rounded-bl-sm border-white/10',
                            )}
                          >
                            <p className="text-sm wrap-anywhere whitespace-pre-wrap">{m.text}</p>
                            <p className="text-right text-xs text-zinc-400">
                              <span className="sr-only">
                                {mine ? 'Вы' : conversation.otherUser.nickname} ·{' '}
                              </span>
                              <time dateTime={m.createdAt}>{timeFormat.format(date)}</time>
                            </p>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ol>
                </div>
              ) : (
                <p className="rounded-lg bg-black/20 px-4 py-4 text-center text-sm text-zinc-400">
                  {conversation.listing
                    ? 'Начните переписку об этом объявлении.'
                    : 'Отправьте первое сообщение байкеру.'}
                </p>
              )}
              <MessageComposer
                conversationId={id}
                userId={userId}
                messages={messages}
                onSent={(message) => {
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
