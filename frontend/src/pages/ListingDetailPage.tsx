import { useLanguage } from '@/hooks/useLanguage';
import { useApiGet } from '@/hooks/useApiGet';
import { t } from '@/lib/language';
import { ListingPhoto } from '@/features/listings/ListingPhoto';
import { GearSummary } from '@/features/listings/GearFields';
import { MotorcycleSummary } from '@/features/listings/MotorcycleDetails';
import { useLayoutEffect, useState } from 'react';
import { Link, useNavigationType, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/features/auth/AuthContext';
import { Skeleton } from '@/components/ui/Skeleton';
import { RequestError } from '@/components/ui/RequestError';
import { useListing } from '@/hooks/useListings';
import { formatDate, formatMileage, listingPrice } from '@/lib/utils';

function BrandName({ name }: { name: string }) {
  const { data } = useApiGet('/api/v1/motorcycle-brands');
  return data?.options?.find((option) => option.value === name)?.label ?? name;
}
export function ListingDetailPage() {
  const language = useLanguage();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (navigation !== 'POP') window.scrollTo(0, 0);
  }, [id, navigation]);

  const { data: listing, loading, notFound, error, retry } = useListing(id!);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <Skeleton className="mb-4 aspect-video" />
        <Skeleton className="h-8 w-2/3" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 text-center">
        {error && !notFound ? (
          <RequestError message={t('Не удалось загрузить объявление.')} retry={retry} />
        ) : (
          <p className="text-muted">{t('Объявление не найдено')}</p>
        )}
        <Link to="/listings" className="text-accent mt-4 inline-block">
          ← Назад
        </Link>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{listing.title} — La Moto</title>
      </Helmet>

      <div className="mx-auto max-w-4xl px-4 py-8">
        <Link to="/listings" className="text-accent mb-4 inline-block text-sm hover:underline">
          {t('← Все объявления')}
        </Link>

        <div className="glass-panel overflow-hidden rounded-xl">
          <ListingGallery
            key={listing.id}
            title={listing.title}
            urls={listing.imageUrls?.length ? listing.imageUrls : [listing.imageUrl]}
          />
          <div className="p-6">
            <div className="mb-2 flex flex-wrap gap-2">
              {listing.isPremium && <Badge variant="premium">Premium</Badge>}
              {listing.sourceLabel && (
                <Badge variant="source">{listing.sourceLabel[language]}</Badge>
              )}
              <Badge>{listing.condition}</Badge>
            </div>
            <h1 className="mb-2 text-2xl font-bold">{listing.title}</h1>
            <p className="text-accent mb-4 text-3xl font-bold">{listingPrice(listing)}</p>
            {listing.type === 'part' && listing.partKind && (
              <p className="text-muted mb-3 text-sm">
                {t('Тип запчасти · ')}
                {listing.partKind === 'original' ? t('Оригинал') : 'Аналог'}
              </p>
            )}
            {listing.type === 'gear' && <GearSummary fields={listing} />}
            <MotorcycleSummary details={listing.motorcycle} />
            <p className="text-muted mb-6">{listing.description}</p>

            <div className="mb-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              {listing.brand && listing.type !== 'gear' && (
                <div>
                  <span className="text-muted">Марка</span>
                  <p className="font-medium">
                    <BrandName name={listing.brand} />
                  </p>
                </div>
              )}
              {listing.model && (
                <div>
                  <span className="text-muted">Модель</span>
                  <p className="font-medium">{listing.model}</p>
                </div>
              )}
              {listing.year && (
                <div>
                  <span className="text-muted">{t('Год')}</span>
                  <p className="font-medium">{listing.year}</p>
                </div>
              )}
              {listing.type === 'motorcycle' && listing.mileageKm != null && (
                <div>
                  <span className="text-muted">{t('Пробег')}</span>
                  <p className="font-medium">{formatMileage(listing.mileageKm)}</p>
                </div>
              )}
              <div>
                <span className="text-muted">{t('Город')}</span>
                <p className="font-medium">{listing.city}</p>
              </div>
            </div>

            <p className="text-muted mb-6 text-xs">
              {t('Опубликовано: ')}
              {formatDate(listing.createdAt)}
            </p>
            {(listing.contactName || listing.phone || listing.publicEmail) && (
              <h2 className="mb-2 font-semibold">{t('Контакты для покупателей')}</h2>
            )}
            {listing.contactName && <p className="mb-2 wrap-anywhere">{listing.contactName}</p>}
            {listing.publicEmail && (
              <a
                className="mb-3 block w-fit wrap-anywhere underline"
                href={'mailto:' + listing.publicEmail}
              >
                {listing.publicEmail}
              </a>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {listing.phone && (
                <div className="flex max-w-full items-center gap-2">
                  <a
                    href={'tel:' + listing.phone}
                    className="inline-flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-0 rounded-lg border border-white/20 px-4 py-2 font-medium hover:bg-white/10"
                  >
                    {t('Позвонить')} <span dir="ltr">{listing.phone}</span>
                  </a>
                  {listing.viberChatUrl && (
                    <a
                      href={listing.viberChatUrl}
                      aria-label={t('Написать продавцу в Viber')}
                      title={t('Написать продавцу в Viber')}
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#6651ad] text-white hover:bg-[#7963bf] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="size-6"
                      >
                        <path d="M7.1 19.8 6.8 23l4-3c3.4.3 6.4 0 8.3-1.6 2.8-2.2 2.9-10.9.4-13.6C17.3 2.4 7.6 2 4.7 4.7 2 7.2 2 15.8 4.2 18c.8.8 1.8 1.4 2.9 1.8Z" />
                        <path
                          fill="currentColor"
                          stroke="none"
                          d="M7 6.9c-.9.4-1.1 1.1-.9 2.2.7 3.8 5.1 8 8.8 8.3 1 .1 2.1-.8 2.2-1.8.1-.5-.4-.8-1-1.2l-1.6-1c-.4-.2-.8-.1-1.1.3l-.5.6c-.2.2-.5.2-.8.1-1.7-.7-3-2-3.7-3.5-.1-.4-.1-.6.2-.8l.6-.6c.4-.3.4-.8.1-1.2l-1.1-1.7c-.4-.5-.8-.3-1.2-.1Z"
                        />
                        <path d="M12.4 6.2a5.6 5.6 0 0 1 5.5 5.5m-5.3-3.1a3 3 0 0 1 2.9 2.9" />
                      </svg>
                    </a>
                  )}
                </div>
              )}
              {listing.sellerId &&
                !listing.sourceLabel &&
                (user?.id === listing.sellerId ? (
                  <Link className="text-accent text-sm hover:underline" to="/profile/messages">
                    {t('Переписки с покупателями')}
                  </Link>
                ) : (
                  <Link
                    className="bg-accent hover:bg-accent-hover inline-flex rounded-lg px-4 py-2 font-medium text-white"
                    to={'/listings/' + encodeURIComponent(listing.id) + '/contact'}
                  >
                    {t('Написать продавцу')}
                  </Link>
                ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function ListingGallery({ title, urls }: { title: string; urls: string[] }) {
  const [index, setIndex] = useState(0);
  return (
    <>
      <ListingPhoto src={urls[index] ?? urls[0]} alt={title} />
      {urls.length > 1 && (
        <div className="flex flex-wrap gap-2 p-3" aria-label={t('Фотографии объявления')}>
          {urls.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t('Показать фото ') + (i + 1)}
              aria-pressed={i === index}
              className={
                'overflow-hidden rounded border-2 ' +
                (i === index ? 'border-accent' : 'border-transparent')
              }
            >
              <img src={url} alt="" loading="lazy" className="h-12 w-16 object-scale-down" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
