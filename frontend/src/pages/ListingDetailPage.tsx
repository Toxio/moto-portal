import { ExchangeBadge } from '@/features/listings/ExchangeBadge';
import { ListingReport } from '@/features/listings/ListingReport';
import { useLanguage } from '@/hooks/useLanguage';
import { useApiGet } from '@/hooks/useApiGet';
import { t } from '@/lib/language';
import { ExchangeOffers } from '@/features/exchange/ExchangeOffers';
import { ListingActions } from '@/features/saved/ListingActions';
import { ListingGallery } from '@/features/listings/ListingGallery';
import { GearSummary } from '@/features/listings/GearFields';
import { MotorcycleSummary } from '@/features/listings/MotorcycleDetails';
import { listingProperties, track } from '@/lib/analytics';
import { useEffect, useRef, useLayoutEffect } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/features/auth/AuthContext';
import { Skeleton } from '@/components/ui/Skeleton';
import { RequestError } from '@/components/ui/RequestError';
import type { ResponseBody } from '@/lib/api';
import { useListing } from '@/hooks/useListings';
import {
  allowsExchange,
  allowsNegotiation,
  formatDate,
  formatMileage,
  listingPrice,
} from '@/lib/utils';

function BrandName({ name }: { name: string }) {
  const { data } = useApiGet('/api/v1/motorcycle-brands');
  return data?.options?.find((option) => option.value === name)?.label ?? name;
}
function CatalogBackLink({ className }: { className: string }) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const fromCatalog = typeof state?.catalogSearch === 'string';
  const fromPortal = typeof state?.portalSearch === 'string';
  return (
    <Link
      to={
        fromPortal
          ? '/search' + state.portalSearch
          : '/listings' + (fromCatalog ? state.catalogSearch : '')
      }
      className={className}
      onClick={(event) => {
        if (
          (fromCatalog || fromPortal) &&
          event.button === 0 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey
        ) {
          event.preventDefault();
          void navigate(-1);
        }
      }}
    >
      {t(fromPortal ? '← К результатам поиска' : '← Все объявления')}
    </Link>
  );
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

  const { key } = useLocation();
  const lastView = useRef<string | null>(null);
  useEffect(() => {
    if (!loading && listing?.id === id && listing && lastView.current !== key) {
      lastView.current = key;
      track('listing_viewed', listingProperties(listing));
    }
  }, [id, key, listing, loading]);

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
        <CatalogBackLink className="text-accent mt-4 inline-block" />
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{listing.title} — La Moto</title>
      </Helmet>

      <div className="mx-auto max-w-4xl px-4 py-8">
        <CatalogBackLink className="text-accent mb-4 inline-block text-sm hover:underline" />

        <div className="glass-panel overflow-hidden rounded-xl">
          <ListingGallery
            key={listing.id}
            title={listing.title}
            urls={listing.imageUrls?.length ? listing.imageUrls : [listing.imageUrl]}
          />
          <div className="px-4 py-5 sm:p-6">
            <div className="mb-2 flex flex-wrap gap-2">
              {listing.isPremium && <Badge variant="premium">Premium</Badge>}
              {listing.sourceLabel && (
                <Badge variant="source">{listing.sourceLabel[language]}</Badge>
              )}
              <Badge>{listing.condition}</Badge>
            </div>
            <h1 className="mb-2 text-2xl font-bold">{listing.title}</h1>
            <p className="text-accent mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-3xl font-bold">
              <span>{listingPrice(listing)}</span>
              <ExchangeBadge listing={listing} />
            </p>
            <div className="mb-5">
              <ListingActions id={listing.id} type={listing.type} />
            </div>
            {listing.type === 'part' && listing.partKind && (
              <p className="text-muted mb-3 text-sm">
                {t('Тип запчасти · ')}
                {listing.partKind === 'original' ? t('Оригинал') : 'Аналог'}
              </p>
            )}
            {listing.type === 'gear' && <GearSummary fields={listing} />}
            <MotorcycleSummary details={listing.motorcycle} />
            <p className="mb-6 max-w-prose leading-relaxed wrap-anywhere whitespace-pre-wrap text-zinc-200">
              {listing.description}
            </p>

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
              {allowsNegotiation(listing) && (
                <div>
                  <span className="text-muted">{t('Возможен торг')}</span>
                  <p className="font-medium">{t('Да')}</p>
                </div>
              )}
            </div>

            <p className="text-xs text-zinc-400">
              {listing.source === 'rst' ? t('Примерная дата публикации: ') : t('Опубликовано: ')}
              {formatDate(listing.createdAt)}
            </p>
          </div>
          <SellerContacts listing={listing} own={user?.id === listing.sellerId} />
        </div>
        <ListingReport key={listing.id} id={listing.id} />
        {listing.type === 'motorcycle' && listing.sellerId && allowsExchange(listing) && (
          <ExchangeOffers
            key={listing.id + ':' + (user?.id ?? 'guest')}
            id={listing.id}
            sellerId={listing.sellerId}
            currency={listing.currency}
          />
        )}
      </div>
    </>
  );
}

const contactAction =
  'inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:flex-none sm:px-4';

function SellerContacts({
  listing,
  own,
}: {
  listing: ResponseBody<'/api/v1/listings/{id}'>;
  own: boolean;
}) {
  const { contactName, phone, publicEmail, viberChatUrl, telegramChatUrl } = listing;
  const hasChat = !!listing.sellerId && !listing.sourceLabel;
  if (!contactName && !phone && !publicEmail && !telegramChatUrl && !hasChat) return null;
  const displayPhone = phone?.replace(/^(\+380)(\d{2})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4 $5');
  return (
    <section
      aria-labelledby="seller-contacts-title"
      className="relative border-t border-white/10 bg-[#18181b] px-4 py-5 sm:px-6 sm:py-6"
    >
      <div
        aria-hidden="true"
        className="bg-accent absolute -top-px left-4 h-0.5 w-10 rounded-full sm:left-6"
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h2 id="seller-contacts-title" className="font-sans text-sm font-medium text-zinc-300">
            {t('Контакты продавца')}
          </h2>
          {contactName && <p className="mt-1 text-lg font-semibold wrap-anywhere">{contactName}</p>}
          {phone && (
            <p
              dir="ltr"
              className="mt-1 text-xl font-semibold tracking-tight text-white tabular-nums sm:text-2xl"
            >
              {displayPhone}
            </p>
          )}
          {publicEmail && (
            <a
              className="mt-1 block w-fit text-sm wrap-anywhere text-zinc-300 underline decoration-zinc-600 underline-offset-4 hover:text-white"
              href={'mailto:' + publicEmail}
              onClick={() => {
                if (!own)
                  track('seller_contacted', { ...listingProperties(listing), channel: 'email' });
              }}
            >
              {publicEmail}
            </a>
          )}
        </div>
        {(phone || hasChat || telegramChatUrl) && (
          <div
            className={
              hasChat && (viberChatUrl || telegramChatUrl)
                ? 'grid grid-cols-2 gap-2 sm:flex sm:max-w-[65%] sm:flex-wrap sm:justify-end'
                : phone && (viberChatUrl || telegramChatUrl)
                  ? 'grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-2 sm:flex sm:shrink-0'
                  : 'flex flex-wrap gap-2 sm:shrink-0'
            }
          >
            {phone && (
              <a
                href={'tel:' + phone}
                onClick={() => {
                  if (!own)
                    track('seller_contacted', { ...listingProperties(listing), channel: 'phone' });
                }}
                className={contactAction + ' bg-accent hover:bg-accent-hover text-white'}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-4 shrink-0"
                >
                  <path d="M7.4 3.5H4.8c-.9 0-1.6.7-1.5 1.6.6 8.3 7.3 15 15.6 15.6.9.1 1.6-.6 1.6-1.5v-2.6c0-.6-.4-1.2-1-1.4l-3.1-1.1c-.5-.2-1.1 0-1.5.4l-1.3 1.3a14.6 14.6 0 0 1-5.4-5.4l1.3-1.3c.4-.4.6-1 .4-1.5L8.8 4.5c-.2-.6-.8-1-1.4-1Z" />
                </svg>
                {t('Позвонить')}
              </a>
            )}
            {phone && viberChatUrl && (
              <a
                href={viberChatUrl}
                onClick={() => {
                  if (!own)
                    track('seller_contacted', { ...listingProperties(listing), channel: 'viber' });
                }}
                aria-label={t('Написать продавцу в Viber')}
                className={
                  contactAction +
                  ' border border-[#a58bfa]/35 bg-[#30273e] text-[#ded2ff] hover:bg-[#443453]'
                }
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-5 shrink-0"
                >
                  <path d="M7.1 19.8 6.8 23l4-3c3.4.3 6.4 0 8.3-1.6 2.8-2.2 2.9-10.9.4-13.6C17.3 2.4 7.6 2 4.7 4.7 2 7.2 2 15.8 4.2 18c.8.8 1.8 1.4 2.9 1.8Z" />
                  <path
                    fill="currentColor"
                    stroke="none"
                    d="M7 6.9c-.9.4-1.1 1.1-.9 2.2.7 3.8 5.1 8 8.8 8.3 1 .1 2.1-.8 2.2-1.8.1-.5-.4-.8-1-1.2l-1.6-1c-.4-.2-.8-.1-1.1.3l-.5.6c-.2.2-.5.2-.8.1-1.7-.7-3-2-3.7-3.5-.1-.4-.1-.6.2-.8l.6-.6c.4-.3.4-.8.1-1.2l-1.1-1.7c-.4-.5-.8-.3-1.2-.1Z"
                  />
                  <path d="M12.4 6.2a5.6 5.6 0 0 1 5.5 5.5m-5.3-3.1a3 3 0 0 1 2.9 2.9" />
                </svg>
                Viber
              </a>
            )}
            {telegramChatUrl && (
              <a
                href={telegramChatUrl}
                onClick={() => {
                  if (!own)
                    track('seller_contacted', {
                      ...listingProperties(listing),
                      channel: 'telegram',
                    });
                }}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('Написать продавцу в Telegram')}
                className={
                  contactAction +
                  ' border border-sky-400/35 bg-sky-950 text-sky-100 hover:bg-sky-900'
                }
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="size-5 shrink-0"
                >
                  <path d="M21.5 3.8 18 20c-.25 1.15-.95 1.45-1.91.79l-5.3-3.9-2.56 2.46c-.28.28-.52.52-1.06.52l.38-5.42 9.87-8.92c.42-.38-.09-.59-.65-.21L4.58 13.01.92 11.87c-1.07-.34-1.09-1.07.22-1.58L20.34 2.9c.89-.33 1.66.2 1.16.9Z" />
                </svg>
                Telegram
              </a>
            )}
            {hasChat && (
              <Link
                to={
                  own
                    ? '/profile/messages'
                    : '/listings/' + encodeURIComponent(listing.id) + '/contact'
                }
                className={
                  contactAction +
                  (phone
                    ? ' border border-white/15 bg-white/5 hover:bg-white/10'
                    : ' bg-accent hover:bg-accent-hover text-white')
                }
              >
                {own ? t('Мои переписки') : t('Написать продавцу')}
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
