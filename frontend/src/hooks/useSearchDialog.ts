import { track } from '@/lib/analytics';
import { t } from '@/lib/language';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { paths } from '@/generated/api';
import { ApiError, getJson, requestJson, type ResponseBody } from '@/lib/api';

const dialogPath = '/api/v1/search-dialog';
const messagesPath = '/api/v1/search-dialog/messages';
export type SearchDialog = ResponseBody<typeof dialogPath>;
type Message = paths[typeof messagesPath]['post']['requestBody']['content']['application/json'];
type Command =
  | { kind: 'open' }
  | { kind: 'next'; cursor: string; version: number }
  | { kind: 'send'; body: Message };
type Failure = { message: string; retry?: Command };

function failed(command: Command, error: unknown): Failure {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_SEARCH_MESSAGE') return { message: error.message };
    if (error.status === 409 || error.status === 401 || error.status === 403) {
      return {
        message: t('Диалог изменился или срок сессии истёк. Загрузите текущий поиск.'),
        retry: { kind: 'open' },
      };
    }
    if (error.status === 400 && command.kind === 'send')
      return {
        message: t('Не удалось применить уточнение. Проверьте запрос или выберите другой вариант.'),
      };
  }
  return {
    message: t('Не удалось обновить поиск. Проверьте соединение и повторите попытку.'),
    retry: command,
  };
}

export function useSearchDialog() {
  const [dialog, setDialog] = useState<SearchDialog>();
  const [busy, setBusy] = useState(true);
  const [failure, setFailure] = useState<Failure>();
  const active = useRef<AbortController | null>(null);

  const execute = useCallback(async (command: Command) => {
    if (active.current) return false;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(true);
    setFailure(undefined);
    try {
      if (command.kind === 'send') {
        const next = await requestJson<SearchDialog>(messagesPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(command.body),
          signal,
        });
        if (!signal.aborted) {
          setDialog(next);
          if (Object.keys(next.filters).length)
            track('search_completed', {
              search_area: 'dialog',
              search_outcome: next.total ? 'found' : 'empty',
            });
        }
      } else if (command.kind === 'next') {
        const page = await getJson(
          dialogPath,
          signal,
          new URLSearchParams({ cursor: command.cursor }).toString(),
        );
        if (page.version === command.version) {
          if (!signal.aborted)
            setDialog((previous) => {
              const items = new Map(previous?.items.map((item) => [item.id, item]));
              for (const item of page.items) items.set(item.id, item);
              return { ...page, items: [...items.values()] };
            });
        } else {
          const current = await getJson(dialogPath, signal);
          if (!signal.aborted) setDialog(current);
        }
      } else {
        const current = await getJson(dialogPath, signal);
        if (!signal.aborted) setDialog(current);
      }
      return !signal.aborted;
    } catch (error) {
      if (!signal.aborted) setFailure(failed(command, error));
      return false;
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }, []);

  useEffect(() => {
    void execute({ kind: 'open' });
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [execute]);

  function send(input: { text: string } | { action: string }) {
    if (!dialog) return Promise.resolve(false);
    const previous = failure?.retry;
    if (
      previous?.kind === 'send' &&
      previous.body.version === dialog.version &&
      ('text' in input ? previous.body.text === input.text : previous.body.action === input.action)
    )
      return execute(previous);
    return execute({
      kind: 'send',
      body: { version: dialog.version, clientMessageId: crypto.randomUUID(), ...input },
    });
  }

  return {
    dialog,
    busy,
    failure,
    send,
    more: () =>
      dialog?.nextCursor &&
      execute({ kind: 'next', version: dialog.version, cursor: dialog.nextCursor }),
    retry: () => failure?.retry && execute(failure.retry),
  };
}
