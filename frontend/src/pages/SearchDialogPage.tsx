import { useLanguage } from '@/hooks/useLanguage';
import { t, locale } from '@/lib/language';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useSearchParams } from 'react-router-dom';
import { Disclosure } from '@/components/ui/Disclosure';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ListingCard } from '@/features/listings/ListingCard';
import { useSearchDialog, type SearchDialog } from '@/hooks/useSearchDialog';
import { formatMileage } from '@/lib/utils';

function filterChips(filters: SearchDialog['filters']) {
  const types = { motorcycle: 'Мотоцикл', part: t('Запчасть'), gear: t('Экипировка') };
  const conditions = { new: t('Новое'), used: t('Б/у'), 'for-parts': t('На запчасти') };
  const money = (n: number) =>
    n.toLocaleString(locale) + (filters.currency ? ' ' + filters.currency : '');
  return [
    ['q', filters.q],
    ['type', filters.type && types[filters.type]],
    ['brand', filters.brand],
    ['city', filters.city],
    ['condition', filters.condition && conditions[filters.condition]],
    [
      'minPrice',
      filters.minPrice !== undefined ? t('Цена от ') + money(filters.minPrice) : undefined,
    ],
    [
      'maxPrice',
      filters.maxPrice !== undefined ? t('Цена до ') + money(filters.maxPrice) : undefined,
    ],
    [
      'maxMileageKm',
      filters.maxMileageKm !== undefined
        ? t('Пробег до ') + formatMileage(filters.maxMileageKm)
        : undefined,
    ],
  ].filter((pair): pair is [string, string] => Boolean(pair[1]));
}

export default function SearchDialogPage() {
  useLanguage();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState('');
  useEffect(() => {
    const incoming = params.get('q');
    if (incoming === null) return;
    setText(incoming.slice(0, 200));
    const next = new URLSearchParams(params);
    next.delete('q');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const { dialog, busy, failure, send, more, retry } = useSearchDialog();
  const history = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [dialog?.version]);
  const locked = busy || failure?.retry?.kind === 'open';
  const chips = dialog ? filterChips(dialog.filters) : [];
  const lastReply = dialog?.messages.at(-1)?.reply;
  async function submit(event: FormEvent) {
    event.preventDefault();
    const query = text.trim();
    if (query && (await send({ text: query }))) setText('');
  }
  async function retryRequest() {
    const pending = failure?.retry;
    if ((await retry()) && pending?.kind === 'send' && pending.body.text === text.trim()) {
      setText('');
    }
  }

  return (
    <>
      <Helmet>
        <title>{t('Подбор объявлений — La Moto')}</title>
      </Helmet>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <Link to="/listings" className="text-accent text-sm hover:underline">
          {t('← Все объявления')}
        </Link>
        <h1 className="mt-3 mb-5 text-3xl font-bold">{t('Подбор объявлений')}</h1>
        <section
          className="glass-panel space-y-4 rounded-xl p-4 sm:p-6"
          aria-label={t('Поисковый диалог')}
          aria-busy={busy}
        >
          {!dialog && busy && (
            <p className="text-muted" role="status">
              {t('Открываем диалог…')}
            </p>
          )}
          {dialog && (
            <>
              {dialog.messages.length > 0 && (
                <ol
                  ref={history}
                  aria-live="polite"
                  aria-label={t('История диалога')}
                  className="max-h-80 space-y-3 overflow-y-auto"
                >
                  {dialog.messages.map((m, index) => (
                    <li key={index} className="flex flex-col gap-2">
                      <p className="bg-accent/15 max-w-[88%] self-end rounded-xl rounded-br-sm px-4 py-2 text-sm wrap-anywhere">
                        {m.text}
                      </p>
                      <p className="text-sm wrap-anywhere">{t(m.reply)}</p>
                    </li>
                  ))}
                </ol>
              )}
              {dialog.prompt !== lastReply && <p className="font-medium">{t(dialog.prompt)}</p>}
              {dialog.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2" aria-label={t('Варианты уточнения')}>
                  {dialog.suggestions.map((s) => (
                    <Button
                      size="sm"
                      variant="secondary"
                      key={s.action}
                      disabled={locked}
                      onClick={() => void send({ action: s.action })}
                    >
                      {t(s.label)}
                    </Button>
                  ))}
                </div>
              )}
              <form onSubmit={submit} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <Input
                  aria-label={t('Сообщение для подбора')}
                  className="min-w-0 flex-[1_1_12rem]"
                  maxLength={200}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t('Например, Honda до 5000 км')}
                  disabled={locked}
                />
                <Button type="submit" disabled={locked || !text.trim()}>
                  {t('Отправить')}
                </Button>
              </form>
            </>
          )}
          {failure && (
            <div role="alert" className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-red-300">{failure.message}</p>
              {failure.retry && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void retryRequest()}
                >
                  {failure.retry.kind === 'open' ? t('Загрузить диалог') : t('Повторить')}
                </Button>
              )}
            </div>
          )}
        </section>
        {dialog && (
          <>
            {chips.length > 0 && (
              <Disclosure
                preferenceKey="la-moto-dialog-filters"
                title={t('Применённые фильтры') + ' (' + chips.length + ')'}
                className="mt-6"
                initiallyOpen
              >
                <div className="flex flex-wrap items-center gap-2">
                  {chips.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className="border-accent/40 bg-accent/10 hover:bg-accent/20 rounded-full border px-3 py-1 text-sm"
                      disabled={locked}
                      aria-label={t('Снять фильтр: ') + label}
                      onClick={() => void send({ action: 'remove:' + key })}
                    >
                      {label} <span aria-hidden="true">×</span>
                    </button>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked}
                    onClick={() => void send({ action: 'reset' })}
                  >
                    {t('Сбросить всё')}
                  </Button>
                </div>
              </Disclosure>
            )}
            {dialog.items.length > 0 && (
              <section className="mt-6" aria-label={t('Найденные объявления')}>
                <h2 className="mb-3 text-xl font-bold">{t('Подходящие объявления')}</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {dialog.items.map((item) => (
                    <ListingCard key={item.id} listing={item} />
                  ))}
                </div>
              </section>
            )}
            {(chips.length > 0 || dialog.items.length > 0) && (
              <ListingProgress page={dialog} loading={!!locked} failed={!!failure} more={more} />
            )}
            {chips.length > 0 && dialog.items.length === 0 && (
              <p className="text-muted mt-6" role="status">
                {t('Объявления не найдены.')}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}
