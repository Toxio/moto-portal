import { useState } from 'react';
import { ExchangeCard, CloseExchange } from '@/features/exchange/ExchangeCard';
import { ApiError } from '@/lib/api';
import { t } from '@/lib/language';
import { Button } from '@/components/ui/Button';
import { changeMessage, type Message } from './api';

type Props = {
  chatId: string;
  message: Message;
  mine: boolean;
  sender: string;
  time: string;
  onChanged: (message: Message) => void;
  refresh: () => void;
};

export function MessageContent({ chatId, message, mine, sender, time, onChanged, refresh }: Props) {
  const [mode, setMode] = useState<'closed' | 'actions' | 'edit' | 'delete'>('closed');
  const [draft, setDraft] = useState('');
  const [baseRevision, setBaseRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const editing = mode === 'edit' && !message.deletedAt;
  const close = () => {
    setMode('closed');
    setError('');
  };

  async function copyText() {
    try {
      await navigator.clipboard.writeText(
        message.exchange ? t('Обмен') + ' · ' + message.exchange.title : message.text,
      );
      close();
      setCopied(true);
    } catch {
      setError(t('Выделите текст сообщения и скопируйте его.'));
    }
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await changeMessage(
        chatId,
        message.id,
        editing ? { text: draft.trim(), revision: baseRevision } : undefined,
      );
      onChanged(updated);
      close();
    } catch (reason) {
      setError(
        reason instanceof ApiError && reason.status === 409
          ? t('Сообщение уже изменено. Откройте редактирование заново.')
          : t('Не удалось сохранить изменение. Попробуйте ещё раз.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy) close();
      }}
    >
      {editing ? (
        <textarea
          autoFocus
          maxLength={2000}
          rows={3}
          aria-label={t('Редактировать сообщение')}
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full min-w-0 rounded-md border border-white/25 bg-black/30 px-2 py-1 text-base"
        />
      ) : message.exchange && !message.deletedAt ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">{t('Предложение обмена')}</p>
          <ExchangeCard offer={message.exchange} state={message.exchangeState} />
          {message.exchangeState === 'active' && (
            <CloseExchange id={message.id} mine={mine} onClosed={refresh} />
          )}
        </div>
      ) : (
        <p
          className={
            message.deletedAt
              ? 'text-sm text-zinc-400 italic'
              : 'text-sm wrap-anywhere whitespace-pre-wrap'
          }
        >
          {message.deletedAt ? t('Сообщение удалено') : message.text}
        </p>
      )}
      <div className="flex items-center justify-end gap-2 text-xs text-zinc-400">
        <span className="sr-only">{sender}</span>
        {message.editedAt && !message.deletedAt && <span>{t('изменено')}</span>}
        <time dateTime={message.createdAt}>{time}</time>
        {!message.deletedAt && (
          <button
            type="button"
            aria-label={t('Действия с сообщением')}
            aria-expanded={mode !== 'closed'}
            disabled={busy}
            className="min-h-8 min-w-9 rounded-md text-lg leading-none text-zinc-300 hover:bg-white/10 focus-visible:outline-white"
            onClick={() => {
              if (mode === 'closed') {
                setCopied(false);
                setMode('actions');
              } else close();
            }}
          >
            ⋯
          </button>
        )}
      </div>
      {copied && !message.deletedAt && (
        <p role="status" className="text-right text-xs text-zinc-300">
          {t('Скопировано')}
        </p>
      )}
      {!message.deletedAt && mode === 'actions' && (
        <div className="mt-1 flex flex-wrap gap-2 border-t border-white/15 pt-2">
          <Button size="sm" variant="secondary" onClick={() => void copyText()}>
            {t('Копировать')}
          </Button>
          {mine && (
            <>
              {!message.exchange && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDraft(message.text);
                    setBaseRevision(message.revision);
                    setMode('edit');
                  }}
                >
                  {t('Редактировать')}
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setMode('delete')}>
                {t('Удалить')}
              </Button>
            </>
          )}
          {error && (
            <p role="alert" className="w-full text-sm text-red-300">
              {error}
            </p>
          )}
        </div>
      )}
      {!message.deletedAt && (editing || mode === 'delete') && (
        <>
          {mode === 'delete' && (
            <p className="mt-2 text-sm">{t('Удалить сообщение у обоих участников?')}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy || (editing && !draft.trim())}
              onClick={() => void submit()}
            >
              {editing ? t('Сохранить') : t('Удалить у обоих')}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={close}>
              {t('Отмена')}
            </Button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-300">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
