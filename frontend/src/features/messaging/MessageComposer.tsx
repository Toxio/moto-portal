import { t } from '@/lib/language';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { isPhonePhoto, uploadBody } from '@/lib/photoUpload';
import { ApiError } from '@/lib/api';
type Submission = { clientMessageId: string; text: string; photo?: string };

export function MessageComposer<M extends { senderId: string; clientMessageId: string }>({
  community = false,
  blocked,
  send,
  userId,
  messages,
  onSent,
}: {
  community?: boolean;
  blocked: boolean;
  send: (input: Submission) => Promise<M>;
  userId: string;
  messages: M[];
  onSent: (message: M) => void;
}) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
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
      setPhoto((current) => (current === submission.photo ? undefined : current));
      setText((current) => (current.trim() === submission.text ? '' : current));
    }
  }, [messages, userId]);

  async function choosePhoto(file: File) {
    setError('');
    if (
      !file.size ||
      file.size > 8 * 1024 * 1024 ||
      !(['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || isPhonePhoto(file))
    ) {
      setError(t('Выберите фото JPEG, PNG, WebP или HEIC до 8 МБ.'));
      return;
    }
    setPreparing(true);
    try {
      const blob = await uploadBody(file, 3 * 1024 * 1024);
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      setPhoto(data);
    } catch {
      setError(t('Не удалось открыть файл.'));
    } finally {
      setPreparing(false);
    }
  }

  function insertEmoji(emoji: string) {
    const input = editor.current;
    if (!input) return;
    const start = input.selectionStart;
    const next = text.slice(0, start) + emoji + text.slice(input.selectionEnd);
    if (next.length > 2000) return;
    setText(next);
    setShowEmoji(false);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = text.trim();
    if (blocked || preparing || (!clean && !photo) || sending.current) return;
    if (pending.current?.text !== clean || pending.current?.photo !== photo)
      pending.current = { clientMessageId: crypto.randomUUID(), text: clean, photo };
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const message = await send(pending.current);
      onSent(message);
      setText('');
      setPhoto(undefined);
      setShowEmoji(false);
      pending.current = undefined;
    } catch (reason) {
      if (!pending.current) return;
      setError(
        reason instanceof ApiError &&
          ['MAP_MESSAGES_DISABLED', 'INVALID_PHOTO', 'MEDIA_STORAGE_FULL'].includes(reason.code)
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
      {community && (
        <div className="col-span-full space-y-2">
          {photo && (
            <div className="flex items-center gap-3">
              <img
                className="size-16 rounded-lg object-cover"
                src={photo}
                alt={t('Прикреплённое фото')}
              />
              <button
                type="button"
                disabled={busy || preparing}
                className="text-sm underline"
                onClick={() => setPhoto(undefined)}
              >
                {t('Убрать фото')}
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input
              ref={picker}
              hidden
              type="file"
              accept="image/jpeg,image/png,image/webp,.heic,.heif"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void choosePhoto(file);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || preparing}
              onClick={() => picker.current?.click()}
            >
              {preparing ? t('Подготавливаем фото…') : t('Фото')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              aria-expanded={showEmoji}
              onClick={() => setShowEmoji(!showEmoji)}
            >
              <span aria-hidden="true">🙂</span> {t('Смайлы')}
            </Button>
          </div>
          {showEmoji && (
            <div className="flex flex-wrap gap-1">
              {['🙂', '😂', '😍', '👍', '🤘', '🏍️', '🔧', '🔥', '❤️', '👋', '🙌', '😎'].map(
                (emoji) => (
                  <button
                    type="button"
                    disabled={busy}
                    key={emoji}
                    className="size-10 rounded-lg text-xl hover:bg-white/10"
                    onClick={() => insertEmoji(emoji)}
                  >
                    {emoji}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      )}
      <label className="grid gap-2 text-sm font-medium">
        <span className="sr-only">{t('Ваше сообщение')}</span>
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError('');
          }}
          disabled={busy}
          ref={editor}
          required={!photo}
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
        disabled={busy || preparing || (!text.trim() && !photo)}
      >
        {busy ? t('Отправляем…') : error ? t('Повторить отправку') : t('Отправить')}
      </Button>
    </form>
  );
}
