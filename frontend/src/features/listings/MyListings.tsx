import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { paths } from '@/generated/api';
import { ApiError, requestApi, requestJson, type ResponseBody } from '@/lib/api';
import { listingPrice } from '@/lib/utils';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { useListingPages } from '@/hooks/useListingPages';

import { Button } from '@/components/ui/Button';
import { RequestError } from '@/components/ui/RequestError';
import { DraftQuestionForm } from './DraftQuestions';
import type { DraftAnswer } from './listingDraft';

type OwnedListing = ResponseBody<'/api/v1/me/listings'>['items'][number];
type Update =
  paths['/api/v1/me/listings/{id}']['patch']['requestBody']['content']['application/json'];
const statuses = {
  published: 'Опубликовано',
  sold: 'Продано',
  archived: 'Снято с публикации',
};

function OwnerListing({
  initial,
  reload,
  onRemoved,
}: {
  initial: OwnedListing;
  reload: () => void;
  onRemoved: () => void;
}) {
  const [listing, setListing] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [confirmation, setConfirmation] = useState<'sold' | 'archived' | 'remove' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const stale = error instanceof ApiError && (error.status === 409 || error.status === 404);

  async function save(update: Omit<Update, 'version'> | 'remove') {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      if (update === 'remove') {
        await requestApi('/api/v1/me/listings/' + encodeURIComponent(listing.id), {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: listing.version }),
        });
        onRemoved();
        return;
      }
      const saved = await requestJson<OwnedListing>(
        '/api/v1/me/listings/' + encodeURIComponent(listing.id),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...update, version: listing.version }),
        },
      );
      setListing(saved);
      setEditing(false);
      setConfirmation(null);
      setNotice(update.status ? t(statuses[saved.status]) : t('Изменения сохранены.'));
    } catch (reason) {
      setError(reason);
    } finally {
      setBusy(false);
    }
  }
  async function requestPremium() {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      setListing(
        await requestJson<OwnedListing>(
          '/api/v1/me/listings/' + encodeURIComponent(listing.id) + '/premium-request',
          { method: 'POST' },
        ),
      );
    } catch (reason) {
      setError(reason);
    } finally {
      setBusy(false);
    }
  }

  function saveFields(values: DraftAnswer) {
    const fields = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => key !== 'type' && listing[key as keyof OwnedListing] !== value,
      ),
    );
    if (values.gearKind !== undefined && values.gearKind !== listing.gearKind) {
      for (const key of ['gearSeason', 'gearSubtype', 'gearMaterial', 'gearSizes'] as const)
        if (values[key] !== undefined) fields[key] = values[key];
    }
    if (
      values.price !== undefined &&
      values.dealMode === 'sale' &&
      listing.dealMode &&
      listing.dealMode !== 'sale'
    )
      fields.price = values.price;
    if (Object.keys(fields).length) void save({ fields });
    else setEditing(false);
  }
  return (
    <article className="glass-panel space-y-3 rounded-xl p-4">
      <div className="flex gap-3">
        <img
          src={listing.imageUrl}
          alt=""
          className="h-16 w-20 shrink-0 rounded-lg object-scale-down"
        />
        <div className="min-w-0">
          <h3 className="font-semibold wrap-anywhere">
            {listing.status === 'published' ? (
              <Link to={'/listings/' + encodeURIComponent(listing.id)} className="hover:underline">
                {listing.title}
              </Link>
            ) : (
              listing.title
            )}
          </h3>
          <p>{listingPrice(listing)}</p>
          <p className="text-muted text-sm">{t(statuses[listing.status])}</p>
        </div>
      </div>
      <fieldset disabled={busy || stale} className="space-y-3">
        {!editing && !confirmation && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditing(true);
                setNotice('');
              }}
            >
              {t('Редактировать')}
            </Button>
            {listing.status !== 'published' && (
              <Button size="sm" onClick={() => void save({ status: 'published' })}>
                {t('Опубликовать снова')}
              </Button>
            )}
            {listing.status === 'published' && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmation('sold')}>
                {t('Отметить проданным')}
              </Button>
            )}
            {listing.status !== 'archived' && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmation('archived')}>
                {t('Снять с публикации')}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setConfirmation('remove')}>
              {t('Удалить объявление')}
            </Button>
          </div>
        )}
        {editing && (
          <>
            <DraftQuestionForm
              step="edit"
              fields={listing}
              onAnswer={saveFields}
              submitLabel={t('Сохранить изменения')}
            />
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t('Отменить редактирование')}
            </Button>
          </>
        )}
        {confirmation && (
          <div className="space-y-2">
            <p className="text-sm">
              {confirmation === 'remove'
                ? t(
                    'Удалить объявление? Оно исчезнет из каталога и списка ваших объявлений. Переписка сохранится.',
                  )
                : (confirmation === 'sold'
                    ? t('Отметить объявление проданным?')
                    : t('Снять объявление с публикации?')) +
                  ' ' +
                  t('Оно исчезнет из каталога.')}
            </p>
            <Button
              size="sm"
              onClick={() =>
                void save(confirmation === 'remove' ? 'remove' : { status: confirmation })
              }
            >
              {confirmation === 'remove' ? t('Удалить') : t('Подтвердить')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmation(null)}>
              {t('Отмена')}
            </Button>
          </div>
        )}
        {listing.status === 'published' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            <p role="status" className="text-muted text-sm">
              {listing.isPremium
                ? t('Premium активен')
                : listing.premiumRequest?.state === 'pending'
                  ? t('Заявка на Premium на рассмотрении')
                  : listing.premiumRequest?.state === 'rejected'
                    ? t('Заявка на Premium отклонена') + ' · ' + listing.premiumRequest.reason
                    : t('Premium поднимает объявление в каталоге и показывает его на главной.')}
            </p>
            {!editing &&
              !confirmation &&
              !listing.isPremium &&
              listing.premiumRequest?.state !== 'pending' && (
                <Button variant="secondary" size="sm" onClick={() => void requestPremium()}>
                  {t('Запросить Premium')}
                </Button>
              )}
          </div>
        )}
      </fieldset>
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {stale ? (
        <RequestError
          message={t('Объявление изменилось. Загрузите актуальные данные.')}
          retry={reload}
        />
      ) : (
        error != null && (
          <p role="alert" className="text-sm text-red-300">
            {error instanceof ApiError && [400, 422].includes(error.status)
              ? t('Проверьте заполненные поля.')
              : t('Не удалось сохранить изменения. Повторите попытку.')}
          </p>
        )
      )}
    </article>
  );
}

export function MyListings() {
  useLanguage();
  const [removedNotice, setRemovedNotice] = useState(false);
  const { data, loading, error, retry, reload, more } = useListingPages('/api/v1/me/listings');
  return (
    <section
      aria-labelledby="my-listings-title"
      className="glass-panel space-y-4 rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="my-listings-title" className="text-xl font-semibold">
          {t('Мои объявления')}
        </h2>
        <Link
          to="/listings/new"
          className="bg-accent hover:bg-accent-hover rounded-lg px-4 py-2 text-sm font-medium text-white"
        >
          {t('Добавить объявление')}
        </Link>
      </div>
      {removedNotice && (
        <p role="status" className="text-sm">
          {t('Объявление убрано. Переписка сохранена.')}
        </p>
      )}
      {loading && !data && (
        <p role="status" className="text-muted">
          {t('Загружаем объявления…')}
        </p>
      )}
      {error && <RequestError message={t('Не удалось загрузить ваши объявления.')} retry={retry} />}
      {data && !data.items.length && (
        <p className="text-muted">{t('У вас пока нет объявлений.')}</p>
      )}
      {data?.items.map((item) => (
        <OwnerListing
          key={item.id + ':' + item.version}
          initial={item}
          reload={reload}
          onRemoved={() => {
            setRemovedNotice(true);
            reload();
          }}
        />
      ))}
      {data && <ListingProgress page={data} loading={loading} failed={!!error} more={more} />}
    </section>
  );
}
