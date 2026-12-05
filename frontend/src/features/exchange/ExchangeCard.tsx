import { useState } from 'react';
import { Link } from 'react-router-dom';
import { type Message } from '@/features/messaging/api';
import { requestJson } from '@/lib/api';
import { formatPrice } from '@/lib/utils';
import { t } from '@/lib/language';
import { Button } from '@/components/ui/Button';

export function ExchangeCard({
  offer,
  state,
}: {
  offer: NonNullable<Message['exchange']>;
  state?: Message['exchangeState'];
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Link
        to={'/listings/' + encodeURIComponent(offer.listingId)}
        className="flex items-center gap-3 hover:underline"
      >
        <img
          src={offer.imageUrl}
          alt=""
          loading="lazy"
          className="size-14 shrink-0 rounded-lg bg-black/25 object-contain"
        />
        <span className="font-semibold wrap-anywhere">{offer.title}</span>
      </Link>
      <p className="text-sm text-zinc-200">
        {offer.payer === 'none' ? (
          t('Без доплаты')
        ) : (
          <>
            {t(
              offer.payer === 'proposer' ? 'Автор предложения доплачивает' : 'Продавец доплачивает',
            )}
            {' · '}
            <strong>{formatPrice(offer.amount, offer.currency)}</strong>
          </>
        )}
      </p>
      {state && state !== 'active' && (
        <p className="text-xs text-zinc-400">
          {t(state === 'withdrawn' ? 'Предложение отозвано' : 'Предложение отклонено')}
        </p>
      )}
    </div>
  );
}

export function CloseExchange({
  id,
  mine,
  onClosed,
}: {
  id: string;
  mine: boolean;
  onClosed: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function close() {
    setBusy(true);
    setError(false);
    try {
      await requestJson('/api/v1/me/exchange-offers/' + encodeURIComponent(id) + '/close', {
        method: 'POST',
      });
      onClosed();
      setConfirm(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      {confirm ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">
            {t(mine ? 'Отозвать предложение?' : 'Отклонить предложение?')}
          </span>
          <Button disabled={busy} size="sm" onClick={() => void close()}>
            {t('Да')}
          </Button>
          <Button disabled={busy} size="sm" variant="secondary" onClick={() => setConfirm(false)}>
            {t('Отмена')}
          </Button>
        </div>
      ) : (
        <button
          type="button"
          className="min-h-10 text-sm text-zinc-300 underline"
          onClick={() => setConfirm(true)}
        >
          {t(mine ? 'Отозвать' : 'Отклонить')}
        </button>
      )}
      {error && <p role="alert">{t('Не удалось сохранить изменение. Попробуйте ещё раз.')}</p>}
    </div>
  );
}
