import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { useAuth } from '@/features/auth/AuthContext';
import { conversationUrl } from '@/features/messaging/api';
import type { operations } from '@/generated/api';
import { useApiGet } from '@/hooks/useApiGet';
import { ApiError, getJson, requestJson, type ResponseBody } from '@/lib/api';
import { t } from '@/lib/language';
import { ExchangeCard, CloseExchange } from './ExchangeCard';

type Proposal =
  operations['proposeMotorcycleExchange']['requestBody']['content']['application/json'];
type Offer = ResponseBody<'/api/v1/listings/{id}/exchange-offers'>['items'][number];
export function ExchangeOffers({
  id,
  sellerId,
  currency,
}: {
  id: string;
  sellerId: string;
  currency: Proposal['currency'];
}) {
  const { user, openAuthModal, loading } = useAuth();
  const own = sellerId === user?.id;
  const [expanded, setExpanded] = useState(false);
  const [sent, setSent] = useState('');
  const [cursor, setCursor] = useState('');
  const list = useApiGet(
    '/api/v1/listings/{id}/exchange-offers',
    cursor ? 'cursor=' + encodeURIComponent(cursor) : '',
    id,
  );
  const ownOffers = useApiGet(
    '/api/v1/listings/{id}/exchange-offers',
    'mine=true',
    id,
    !!user && !own,
  );
  const mine =
    ownOffers.data?.items ??
    list.data?.items.filter((offer) => offer.proposerId === user?.id) ??
    [];
  function refresh() {
    setCursor('');
    list.retry();
    ownOffers.retry();
  }
  return (
    <section
      className="glass-panel mt-5 space-y-4 rounded-xl p-4 sm:p-6"
      aria-labelledby="exchange-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="exchange-heading" className="text-xl font-semibold">
          {t('Предложения обмена')}
        </h2>
        {!own && (
          <Button
            disabled={loading || ownOffers.loading}
            variant={expanded ? 'secondary' : 'outline'}
            size="sm"
            aria-expanded={expanded && !!user}
            onClick={() => {
              if (!user) {
                openAuthModal();
                return;
              }
              setSent('');
              setExpanded(!expanded);
            }}
          >
            {t(
              expanded
                ? 'Закрыть'
                : mine.length
                  ? 'Редактировать предложение'
                  : 'Предложить свой мотоцикл',
            )}
          </Button>
        )}
      </div>
      {expanded && user && !own && (
        <OfferForm
          key={user.id}
          offers={mine}
          targetId={id}
          defaultCurrency={currency}
          onSent={(chat) => {
            setExpanded(false);
            setSent(chat);
            refresh();
          }}
        />
      )}
      {sent && (
        <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">
          {t('Предложение отправлено.')}{' '}
          <Link className="underline" to={conversationUrl(sent)}>
            {t('Открыть переписку')}
          </Link>
        </p>
      )}
      {list.error && (
        <RequestError message={t('Не удалось загрузить предложения обмена.')} retry={list.retry} />
      )}
      {list.loading && (
        <p role="status" className="text-sm text-zinc-400">
          {t('Загрузка…')}
        </p>
      )}
      {list.data &&
        (list.data.items.length ? (
          <ul className="divide-y divide-white/10">
            {list.data.items.map((offer) => (
              <li key={offer.id} className="space-y-2 py-3">
                <ExchangeCard offer={offer} />
                {(own || user?.id === offer.proposerId) && (
                  <OfferActions offer={offer} mine={!own} refresh={refresh} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-400">{t('Пока нет предложений обмена.')}</p>
        ))}
      {(cursor || list.data?.nextCursor) && (
        <div className="flex flex-wrap gap-2">
          {cursor && (
            <Button variant="secondary" size="sm" onClick={() => setCursor('')}>
              {t('К началу')}
            </Button>
          )}
          {list.data?.nextCursor && (
            <Button variant="secondary" size="sm" onClick={() => setCursor(list.data!.nextCursor!)}>
              {t('Следующая страница →')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
function OfferActions({
  offer,
  mine,
  refresh,
}: {
  offer: Offer;
  mine: boolean;
  refresh: () => void;
}) {
  const navigate = useNavigate();
  const [error, setError] = useState(false);
  async function open() {
    setError(false);
    try {
      const chat = await getJson(
        '/api/v1/me/exchange-offers/{id}/conversation',
        undefined,
        '',
        offer.id,
      );
      await navigate(conversationUrl(chat.chatId));
    } catch {
      setError(true);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" variant="secondary" onClick={() => void open()}>
        {t('Обсудить в чате')}
      </Button>
      <CloseExchange id={offer.id} mine={mine} onClosed={refresh} />
      {error && <p role="alert">{t('Не удалось открыть переписку.')}</p>}
    </div>
  );
}
const choices = [
  ['none', 'Без доплаты'],
  ['proposer', 'Я доплачу'],
  ['seller', 'С доплатой продавца'],
] as const;
function OfferForm({
  offers,
  targetId,
  defaultCurrency,
  onSent,
}: {
  offers: Offer[];
  targetId: string;
  defaultCurrency: Proposal['currency'];
  onSent: (id: string) => void;
}) {
  const bikes = useApiGet('/api/v1/me/exchange-motorcycles');
  const [selected, setSelected] = useState(offers[0]?.listingId ?? '');
  const [payer, setPayer] = useState<Proposal['payer']>(offers[0]?.payer ?? 'none');
  const [amount, setAmount] = useState(String(offers[0]?.amount || ''));
  const [currency, setCurrency] = useState(offers[0]?.currency ?? defaultCurrency);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ input: string; key: string }>();
  const items = bikes.data?.items ?? [];
  const offeredId = selected || (items.length === 1 ? items[0].id : '');
  const editing = offers.find((offer) => offer.listingId === offeredId);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !offeredId) return;
    const input = {
      targetId,
      offeredId,
      editId: editing?.id,
      payer,
      amount: payer === 'none' ? 0 : Number(amount),
      currency: payer === 'none' ? defaultCurrency : currency,
    };
    setError('');
    setBusy(true);
    try {
      const signature = JSON.stringify(input);
      if (pending.current?.input !== signature)
        pending.current = { input: signature, key: crypto.randomUUID() };
      const res = await requestJson<{ chatId: string }>('/api/v1/me/exchange-offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, requestKey: pending.current.key } satisfies Proposal),
      });
      onSent(res.chatId);
    } catch (err) {
      setError(
        err instanceof ApiError &&
          [
            'EXCHANGE_EXISTS',
            'OFFER_UNAVAILABLE',
            'INVALID_SUPPLEMENT',
            'MESSAGE_RATE_LIMIT',
          ].includes(err.code)
          ? t(err.message)
          : t('Не удалось отправить предложение. Попробуйте ещё раз.'),
      );
    } finally {
      setBusy(false);
    }
  }
  if (bikes.error)
    return <RequestError message={t('Не удалось загрузить ваши мотоциклы.')} retry={bikes.retry} />;
  if (bikes.loading) return <p role="status">{t('Загрузка…')}</p>;
  if (!items.length)
    return (
      <p className="rounded-xl border border-white/10 p-4 text-sm">
        {t('Для обмена нужно опубликованное объявление о вашем мотоцикле.')}{' '}
        <Link to="/listings/new" className="underline">
          {t('Подать объявление')}
        </Link>
      </p>
    );
  return (
    <form onSubmit={submit}>
      <fieldset
        disabled={busy}
        className="space-y-4 rounded-xl border border-white/10 bg-white/[0.03] p-4"
      >
        <label className="grid gap-1 text-sm">
          {t('Ваш мотоцикл')}
          <Select
            required
            aria-label={t('Ваш мотоцикл')}
            value={offeredId}
            onChange={(value) => {
              const offer = offers.find((item) => item.listingId === value);
              setSelected(value);
              setPayer(offer?.payer ?? 'none');
              setAmount(String(offer?.amount || ''));
              setCurrency(offer?.currency ?? defaultCurrency);
            }}
            options={[
              { value: '', label: t('Выберите мотоцикл') },
              ...items.map((b) => ({ value: b.id, label: b.title })),
            ]}
          />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm">{t('Условия обмена')}</legend>
          <div className="flex flex-wrap gap-2">
            {choices.map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3 text-sm has-checked:border-red-400/70 has-checked:bg-red-500/10"
              >
                <input
                  type="radio"
                  name="exchange-payer"
                  checked={payer === value}
                  onChange={() => setPayer(value)}
                  className="accent-red-600"
                />
                {t(label)}
              </label>
            ))}
          </div>
        </fieldset>
        {payer !== 'none' && (
          <div className="grid max-w-md grid-cols-[minmax(0,1fr)_6rem] items-end gap-2">
            <label className="grid gap-1 text-sm">
              {t('Сумма доплаты')}
              <Input
                required
                type="number"
                inputMode="decimal"
                min="0.01"
                max="9999999999.99"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t('Валюта')}
              <Select
                aria-label={t('Валюта')}
                value={currency}
                onChange={(v) => setCurrency(v as Proposal['currency'])}
                options={['USD', 'UAH', 'EUR'].map((v) => ({ value: v, label: v }))}
              />
            </label>
          </div>
        )}
        <p className="text-xs text-zinc-300">
          {t(
            'Ваш мотоцикл и условия обмена будут видны под объявлением. Обсудить детали с продавцом можно в личной переписке.',
          )}
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy || !offeredId}>
          {t(busy ? 'Отправляем…' : editing ? 'Сохранить' : 'Отправить предложение')}
        </Button>
      </fieldset>
    </form>
  );
}
