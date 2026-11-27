import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ApiError } from '@/lib/api';
import { sendMessage, type Message } from './api';

export function MessageComposer({
  conversationId,
  userId,
  messages,
  onSent,
}: {
  conversationId: string;
  userId: string;
  messages: Message[];
  onSent: (message: Message) => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ clientMessageId: string; text: string }>();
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
    if (!clean || sending.current) return;
    if (pending.current?.text !== clean)
      pending.current = { clientMessageId: crypto.randomUUID(), text: clean };
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const message = await sendMessage(conversationId, pending.current);
      onSent(message);
      setText('');
      pending.current = undefined;
    } catch (reason) {
      if (!pending.current) return;
      setError(
        reason instanceof ApiError && reason.status === 429
          ? 'Вы отправляете сообщения слишком часто. Подождите минуту и повторите.'
          : reason instanceof ApiError && reason.status === 400
            ? 'Проверьте текст сообщения.'
            : 'Не удалось подтвердить отправку. Текст сохранён в форме, можно повторить.',
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3 border-t border-white/10 pt-4" onSubmit={submit}>
      <label className="grid gap-2 text-sm font-medium">
        Ваше сообщение
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError('');
          }}
          disabled={busy}
          required
          maxLength={2000}
          rows={3}
          className="bg-secondary/50 focus:border-accent w-full resize-y rounded-lg border border-white/15 px-3 py-2 text-base outline-none"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || !text.trim()}>
        {busy ? 'Отправляем…' : error ? 'Повторить отправку' : 'Отправить'}
      </Button>
    </form>
  );
}
