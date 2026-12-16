import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { Input } from '@/components/ui/Input';
import { ApiError, requestApi } from '@/lib/api';
import { t } from '@/lib/language';

export function SupportForm() {
  const id = useId();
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
    <Disclosure title={t('Написать в поддержку')}>
      <div role="status">
        {sent && (
          <p className="mb-3 text-sm">
            {t('Сообщение отправлено. Ответ придёт на')} {email.trim()}.
          </p>
        )}
      </div>
      {sent ? (
        <Button type="button" variant="secondary" onClick={() => setSent(false)}>
          {t('Написать ещё')}
        </Button>
      ) : (
        <form onSubmit={submit} noValidate aria-busy={busy}>
          <fieldset disabled={busy} className="grid gap-4">
            <label className="grid gap-1.5 text-sm">
              {t('Почта для ответа')}
              <Input
                type="email"
                name="email"
                autoComplete="email"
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
            <label className="grid gap-1.5 text-sm">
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
                className="bg-secondary/50 focus:border-accent focus:ring-accent w-full resize-y rounded-lg border border-white/10 px-4 py-2.5 text-white outline-none focus:ring-1"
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
            <Button className="justify-self-start" type="submit">
              {busy ? t('Отправляем…') : t('Отправить')}
            </Button>
          </fieldset>
        </form>
      )}
    </Disclosure>
  );
}
