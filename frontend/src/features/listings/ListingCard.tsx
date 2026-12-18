import { ExchangeBadge } from '@/features/listings/ExchangeBadge';
import { useLanguage } from '@/hooks/useLanguage';
import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { cn, formatMileage, listingPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { ListingActions } from '@/features/saved/ListingActions';

export type ListingCardData = NonNullable<ResponseBody<'/api/v1/search'>['items'][number]['card']>;

interface ListingCardProps {
  catalogSearch?: string;
  portalSearch?: string;
  listing: ListingCardData;
}

export function ListingCard({ listing, catalogSearch, portalSearch }: ListingCardProps) {
  const language = useLanguage();
  return (
    <article
      className={cn(
        'glass-panel relative rounded-xl transition-colors hover:border-white/30',
        listing.isPremium && 'premium-listing',
      )}
    >
      <Link
        to={`/listings/${listing.id}`}
        state={
          portalSearch !== undefined
            ? { portalSearch }
            : catalogSearch === undefined
              ? undefined
              : { catalogSearch }
        }
        className="block rounded-xl p-3"
      >
        <div
          className={cn(
            'grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] items-start gap-x-3 gap-y-2 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:gap-x-5 sm:gap-y-1',
            (catalogSearch !== undefined || portalSearch !== undefined) &&
              'lg:grid-cols-[15rem_minmax(0,1fr)_auto]',
          )}
        >
          <h3 className="col-span-2 line-clamp-2 text-lg leading-tight font-semibold wrap-anywhere sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:self-end sm:text-xl">
            {listing.title}
          </h3>
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black/25 sm:col-start-1 sm:row-span-3 sm:row-start-1">
            <img
              src={listing.imageUrl}
              alt=""
              className="size-full object-contain"
              loading="lazy"
            />
            {listing.isPremium && (
              <Badge variant="premium" className="absolute bottom-1 left-1">
                Premium
              </Badge>
            )}
          </div>
          <div className="min-w-0 space-y-1.5 pb-10 sm:contents sm:space-y-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg leading-tight font-bold text-white tabular-nums sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:justify-end sm:self-start sm:pt-1 sm:text-right sm:text-xl">
              <span>{listingPrice(listing)}</span>
              <ExchangeBadge listing={listing} />
            </p>
            <div className="space-y-1 sm:col-start-2 sm:row-span-2 sm:row-start-2">
              {listing.type === 'motorcycle' && (
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-200 [&>span+span]:border-l [&>span+span]:border-white/20 [&>span+span]:pl-2">
                  {listing.year != null && <span>{listing.year}</span>}
                  {listing.mileageKm != null && <span>{formatMileage(listing.mileageKm)}</span>}
                  {listing.motorcycle?.engine != null && (
                    <span>{listing.motorcycle.engine} см³</span>
                  )}
                </p>
              )}
              <p className="text-sm wrap-anywhere text-zinc-400">{listing.city}</p>
              {listing.sourceLabel && (
                <Badge variant="source">{listing.sourceLabel[language]}</Badge>
              )}
            </div>
          </div>
        </div>
      </Link>
      <div className="absolute right-3 bottom-3 sm:right-4 sm:bottom-4">
        <ListingActions compact id={listing.id} type={listing.type} />
      </div>
    </article>
  );
}
