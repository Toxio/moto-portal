import { useLanguage } from '@/hooks/useLanguage';
import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { cn, formatMileage, listingPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { ListingActions } from '@/features/saved/ListingActions';

interface ListingCardProps {
  layout?: 'row' | 'tile';
  catalogSearch?: string;
  listing: ResponseBody<'/api/v1/listings'>['items'][number];
}

export function ListingCard({ listing, catalogSearch, layout = 'row' }: ListingCardProps) {
  const tile = layout === 'tile';
  const language = useLanguage();
  return (
    <article
      className={cn(
        'glass-panel relative rounded-xl transition-colors hover:border-white/30',
        tile && 'aspect-square min-w-0',
        listing.isPremium && 'premium-listing',
      )}
    >
      <Link
        to={`/listings/${listing.id}`}
        state={catalogSearch === undefined ? undefined : { catalogSearch }}
        className={cn('block rounded-xl p-3', tile && 'h-full')}
      >
        <div
          className={
            tile
              ? 'grid h-full grid-rows-[minmax(0,1fr)_auto_auto] gap-2'
              : cn(
                  'grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] items-start gap-x-3 gap-y-2 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:gap-x-5 sm:gap-y-1',
                  catalogSearch !== undefined && 'lg:grid-cols-[15rem_minmax(0,1fr)_auto]',
                )
          }
        >
          <h3
            className={
              tile
                ? 'row-start-2 line-clamp-2 text-lg leading-tight font-semibold wrap-anywhere'
                : 'col-span-2 line-clamp-2 text-lg leading-tight font-semibold wrap-anywhere sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:self-end sm:text-xl'
            }
          >
            {listing.title}
          </h3>
          <div
            className={cn(
              'relative overflow-hidden rounded-lg bg-black/25',
              tile
                ? 'row-start-1 min-h-0'
                : 'aspect-[4/3] sm:col-start-1 sm:row-span-3 sm:row-start-1',
            )}
          >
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
          <div
            className={
              tile ? 'min-w-0 space-y-1' : 'min-w-0 space-y-1.5 pb-10 sm:contents sm:space-y-0'
            }
          >
            <p
              className={cn(
                'text-lg leading-tight font-bold text-white tabular-nums',
                !tile &&
                  'sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:pt-1 sm:text-right sm:text-xl',
              )}
            >
              {listingPrice(listing)}
            </p>
            <div
              className={
                tile
                  ? 'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'
                  : 'space-y-1 sm:col-start-2 sm:row-span-2 sm:row-start-2'
              }
            >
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
      <div
        className={cn(
          'absolute',
          tile ? 'top-4 right-4' : 'right-3 bottom-3 sm:right-4 sm:bottom-4',
        )}
      >
        <ListingActions compact id={listing.id} type={listing.type} />
      </div>
    </article>
  );
}
