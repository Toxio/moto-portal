import { useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, requestApi } from '@/lib/api';
import { t } from '@/lib/language';

export function SupportForm() {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState('');
  const badEmail = !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email.trim());
  const emptyMessage = !message.trim();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSubmitted(true);
    setFailure('');
    if (badEmail || emptyMessage) {
      const field = event.currentTarget.elements.namedItem(badEmail ? 'email' : 'message');
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    setBusy(true);
    try {
      await requestApi('/api/v1/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), message: message.trim() }),
      });
      setSent(true);
      setSubmitted(false);
      setMessage('');
    } catch (error) {
      setFailure(
        error instanceof ApiError && error.status === 429
          ? 'Слишком много попыток. Попробуйте через 15 минут.'
          : 'Не удалось отправить сообщение. Попробуйте позже или напишите на почту поддержки.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        aria-haspopup="dialog"
        aria-controls={id}
        className="h-[46px] shrink-0"
        onClick={() => {
          if (sent) setSent(false);
          dialog.current?.showModal();
        }}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        >
          <path d="M21 14a3 3 0 0 1-3 3H9l-6 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z" />
          <path d="M7 8h10M7 12h7" />
        </svg>
        {t('Написать в поддержку')}
      </Button>
      <dialog
        id={id}
        ref={dialog}
        aria-labelledby={id + '-title'}
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border border-white/15 bg-zinc-900 text-white shadow-2xl backdrop:bg-black/70 sm:inset-0 sm:m-auto sm:w-[28rem] sm:rounded-2xl"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 id={id + '-title'} className="text-2xl font-semibold">
              {t('Поддержка')}
            </h2>
            <button
              type="button"
              aria-label={t('Закрыть')}
              onClick={() => dialog.current?.close()}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div role="status">
            {sent && (
              <p className="mb-5 text-sm leading-relaxed break-words text-zinc-200">
                {t('Сообщение отправлено. Ответ придёт на')} {email.trim()}.
              </p>
            )}
          </div>
          {sent ? (
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
              {t('Закрыть')}
            </Button>
          ) : (
            <form onSubmit={submit} noValidate aria-busy={busy}>
              <fieldset disabled={busy} className="grid gap-4">
                <label className="grid gap-2 text-sm">
                  {t('Почта для ответа')}
                  <Input
                    type="email"
                    name="email"
                    autoComplete="email"
                    className="min-h-[46px] text-base"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={submitted && badEmail}
                    aria-describedby={submitted && badEmail ? id + '-email' : undefined}
                  />
                  {submitted && badEmail && (
                    <span id={id + '-email'} className="text-red-400">
                      {t('Введите корректный адрес почты.')}
                    </span>
                  )}
                </label>
                <label className="grid gap-2 text-sm">
                  {t('Ваше сообщение')}
                  <textarea
                    name="message"
                    rows={4}
                    maxLength={4000}
                    required
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    aria-invalid={submitted && emptyMessage}
                    aria-describedby={submitted && emptyMessage ? id + '-message' : undefined}
                    className="bg-secondary/50 focus:border-accent focus:ring-accent w-full resize-y rounded-lg border border-white/10 px-4 py-2.5 text-base text-white outline-none focus:ring-1"
                  />
                  {submitted && emptyMessage && (
                    <span id={id + '-message'} className="text-red-400">
                      {t('Напишите сообщение для поддержки.')}
                    </span>
                  )}
                </label>
                {failure && (
                  <p role="alert" className="text-sm text-red-400">
                    {t(failure)}
                  </p>
                )}
                <Button className="h-[46px] w-full sm:w-auto sm:justify-self-end" type="submit">
                  {busy ? t('Отправляем…') : t('Отправить')}
                </Button>
              </fieldset>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
