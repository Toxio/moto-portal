import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Input } from '@/components/ui/Input';
import { RequestError } from '@/components/ui/RequestError';
import { ApiError, getJson, type ResponseBody } from '@/lib/api';
import { t } from '@/lib/language';
import { openConversation, conversationUrl } from './api';
import { RiderAvatar, RiderStatus } from './RiderAvatar';
import { usePolling } from './usePolling';

const path = '/api/v1/me/conversations/riders';

export function RecipientPicker() {
  const [input, setInput] = useState('');
  const query = input.trim();
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);
  return (
    <section
      aria-label={t('Новый чат')}
      className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4"
    >
      <label className="grid gap-2 text-sm font-medium">
        {t('Найти собеседника')}
        <Input
          type="search"
          autoFocus
          maxLength={80}
          autoComplete="off"
          placeholder={t('Введите ник')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </label>
      {query.length === 1 ? (
        <p className="text-sm text-zinc-400">{t('Введите минимум два символа.')}</p>
      ) : query === debounced ? (
        <Recipients key={query} query={query} />
      ) : null}
    </section>
  );
}

function Recipients({ query }: { query: string }) {
  const navigate = useNavigate();
  const [users, setUsers] = useState<ResponseBody<typeof path>['items']>();
  const [opening, setOpening] = useState('');
  const [failure, setFailure] = useState('');
  const pending = useRef<AbortController>();
  useEffect(() => () => pending.current?.abort(), []);
  const read = useCallback(
    async (signal: AbortSignal) => {
      const response = await getJson(
        path,
        signal,
        query ? new URLSearchParams({ q: query }).toString() : '',
      );
      if (!signal.aborted) setUsers(response.items);
    },
    [query],
  );
  const { error, refresh } = usePolling(read, 15000);
  async function open(id: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setOpening(id);
    setFailure('');
    try {
      const chat = await openConversation({ bikerId: id, source: 'directory' }, controller.signal);
      if (!controller.signal.aborted) void navigate(conversationUrl(chat.id));
    } catch (reason) {
      if (!controller.signal.aborted)
        setFailure(
          reason instanceof ApiError && [403, 404].includes(reason.status)
            ? reason.message
            : t('Не удалось открыть переписку.'),
        );
    } finally {
      if (!controller.signal.aborted) setOpening('');
      pending.current = undefined;
    }
  }
  return (
    <div className="space-y-2">
      <h3 className="text-sm text-zinc-300">
        {query ? t('Результаты поиска') : t('Сейчас в сети')}
      </h3>
      {!!error && (
        <RequestError message={t('Не удалось загрузить пользователей.')} retry={refresh} />
      )}
      {!users && !error && <p role="status">{t('Загрузка…')}</p>}
      {users?.length === 0 && (
        <p role="status" className="text-sm text-zinc-400">
          {query
            ? t('По этому нику никого не найдено.')
            : t('Сейчас никого нет в сети. Найдите собеседника по нику.')}
        </p>
      )}
      <ul className="max-h-80 divide-y divide-white/10 overflow-y-auto">
        {users?.map((user) => (
          <li key={user.id}>
            <button
              type="button"
              disabled={!!opening}
              onClick={() => void open(user.id)}
              className="focus-visible:outline-accent flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/5"
            >
              <RiderAvatar user={user} />
              <span className="grid min-w-0 flex-1">
                <strong className="truncate">{user.nickname}</strong>
                <RiderStatus online={user.online} />
              </span>
              <span className="text-sm text-sky-200">
                {opening === user.id ? t('Открываем…') : t('Написать')}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {failure && (
        <p role="alert" className="text-sm text-red-300">
          {failure}
        </p>
      )}
    </div>
  );
}
