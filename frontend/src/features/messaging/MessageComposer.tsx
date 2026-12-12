import { t } from '@/lib/language';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
type Submission = { clientMessageId: string; text: string };

export function MessageComposer<M extends { senderId: string; clientMessageId: string }>({
  blocked,
  send,
  userId,
  messages,
  onSent,
}: {
  blocked: boolean;
  send: (input: Submission) => Promise<M>;
  userId: string;
  messages: M[];
  onSent: (message: M) => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<Submission>();
  const sending = useRef(false);

  // Polling can confirm delivery even when the POST response was lost.
  useEffect(() => {
    const submission = pending.current;
    if (
      submission &&
      messages.some(
        (m) => m.senderId === userId && m.clientMessageId === submission.clientMessageId,
      )
    ) {
      pending.current = undefined;
      setError('');
      setText((current) => (current.trim() === submission.text ? '' : current));
    }
  }, [messages, userId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = text.trim();
    if (blocked || !clean || sending.current) return;
    if (pending.current?.text !== clean)
      pending.current = { clientMessageId: crypto.randomUUID(), text: clean };
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const message = await send(pending.current);
      onSent(message);
      setText('');
      pending.current = undefined;
    } catch (reason) {
      if (!pending.current) return;
      setError(
        reason instanceof ApiError && reason.code === 'MAP_MESSAGES_DISABLED'
          ? reason.message
          : reason instanceof ApiError && reason.status === 429
            ? t('Вы отправляете сообщения слишком часто. Подождите минуту и повторите.')
            : reason instanceof ApiError && reason.status === 400
              ? t('Проверьте текст сообщения.')
              : t('Не удалось подтвердить отправку. Текст сохранён в форме, можно повторить.'),
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (blocked)
    return (
      <p role="status" className="border-t border-white/10 pt-3 text-sm text-zinc-400">
        {t('Байкер отключил новые личные чаты.')}
      </p>
    );

  return (
    <form
      className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 border-t border-white/10 pt-3"
      onSubmit={submit}
    >
      <label className="grid gap-2 text-sm font-medium">
        <span className="sr-only">{t('Ваше сообщение')}</span>
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError('');
          }}
          disabled={busy}
          required
          maxLength={2000}
          rows={2}
          placeholder={t('Написать сообщение…')}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.ctrlKey || event.metaKey) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          className="bg-secondary/50 focus:border-accent max-h-40 min-h-12 w-full resize-y rounded-lg border border-white/15 px-3 py-2 text-base outline-none"
        />
      </label>
      {error && (
        <p role="alert" className="order-last col-span-full text-sm text-red-300">
          {error}
        </p>
      )}
      <Button
        className="min-h-12"
        title={t('Отправить (Ctrl / ⌘ + Enter)')}
        type="submit"
        disabled={busy || !text.trim()}
      >
        {busy ? t('Отправляем…') : error ? t('Повторить отправку') : t('Отправить')}
      </Button>
    </form>
  );
}
