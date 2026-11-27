import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { AccountRequired } from '@/features/auth/AccountRequired';
import { useAuth } from '@/features/auth/AuthContext';
import { conversationUrl, messageDate, openConversation } from '@/features/messaging/api';
import { MessageComposer } from '@/features/messaging/MessageComposer';
import { useConversation } from '@/features/messaging/useConversation';
import { isUnavailable } from '@/features/messaging/usePolling';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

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
      <Link className="text-accent text-sm hover:underline" to="/profile#messages">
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
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <Helmet>
        <title>Переписка — La Moto</title>
      </Helmet>
      <Link className="text-accent text-sm hover:underline" to="/profile#messages">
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
              <header className="space-y-1">
                <h1 className="text-2xl font-bold wrap-anywhere">
                  Переписка с {conversation.otherUser.nickname}
                </h1>
                {conversation.listing.status === 'published' ? (
                  <Link
                    className="text-accent break-words hover:underline"
                    to={'/listings/' + encodeURIComponent(conversation.listing.id)}
                  >
                    {conversation.listing.title}
                  </Link>
                ) : (
                  <p className="text-muted break-words">
                    {conversation.listing.title} ·{' '}
                    {conversation.listing.status === 'sold' ? 'Продано' : 'Снято с публикации'}
                  </p>
                )}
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
                  className="flex max-h-[50svh] flex-col-reverse overflow-y-auto"
                  role="log"
                  aria-label="История сообщений"
                  aria-live="polite"
                >
                  <ol className="flex shrink-0 flex-col gap-3 py-1">
                    {messages.map((m) => {
                      const mine = m.senderId === userId;
                      return (
                        <li
                          key={m.id}
                          className={cn(
                            'max-w-[85%] space-y-1 rounded-xl border px-3 py-2',
                            mine
                              ? 'border-accent/25 bg-accent/10 self-end'
                              : 'bg-secondary self-start border-white/10',
                          )}
                        >
                          <p className="text-muted text-xs">
                            <span>{mine ? 'Вы' : conversation.otherUser.nickname}</span> ·{' '}
                            <time dateTime={m.createdAt}>
                              {messageDate.format(new Date(m.createdAt))}
                            </time>
                          </p>
                          <p className="text-sm wrap-anywhere whitespace-pre-wrap">{m.text}</p>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : (
                <p className="text-muted">Сообщений пока нет.</p>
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
