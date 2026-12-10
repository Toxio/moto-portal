import { useState } from 'react';
import { ApiError, requestApi } from '@/lib/api';
import { t } from '@/lib/language';

export function ListingReport({ id }: { id: string }) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [error, setError] = useState('');
  return (
    <section className="mx-px mt-4 px-4 text-sm sm:px-6">
      {sent ? (
        <p role="status">{t('Жалоба отправлена на рассмотрение.')}</p>
      ) : (
        <>
          <button
            type="button"
            className="min-h-11 text-zinc-400 hover:text-white"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t('Пожаловаться на объявление')}
          </button>
          {open && (
            <form
              className="mt-1 grid max-w-lg gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy || !reason.trim()) return;
                setBusy(true);
                setError('');
                try {
                  await requestApi('/api/v1/listings/' + encodeURIComponent(id) + '/reports', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason: reason.trim() }),
                  });
                  setSent(true);
                } catch (err) {
                  setError(
                    err instanceof ApiError && err.status === 429
                      ? 'Слишком много попыток. Попробуйте через 15 минут.'
                      : 'Не удалось отправить жалобу. Попробуйте ещё раз.',
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className="grid gap-1">
                {t('Причина жалобы')}
                <textarea
                  className="rounded-lg border border-white/20 bg-zinc-900 p-3"
                  required
                  rows={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {error && <p role="alert">{t(error)}</p>}
              <button
                type="submit"
                className="bg-accent min-h-11 justify-self-start rounded-lg px-4 font-medium text-white disabled:opacity-50"
                disabled={busy || !reason.trim()}
              >
                {t(busy ? 'Отправка…' : 'Отправить жалобу')}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
