import { useLanguage } from '@/hooks/useLanguage';
import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { cn, formatMileage, listingPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { ListingActions } from '@/features/saved/ListingActions';

interface ListingCardProps {
  catalogSearch?: string;
  listing: ResponseBody<'/api/v1/listings'>['items'][number];
}

export function ListingCard({ listing, catalogSearch }: ListingCardProps) {
  const language = useLanguage();
  return (
    <article
      className={cn(
        'glass-panel hover-glow relative rounded-xl',
        listing.isPremium && 'premium-listing',
      )}
    >
      <Link
        to={`/listings/${listing.id}`}
        state={catalogSearch === undefined ? undefined : { catalogSearch }}
        className="block rounded-xl p-3 sm:p-4"
      >
        <div className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] items-start gap-x-3 gap-y-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-5">
          <h3 className="col-span-2 line-clamp-2 text-lg leading-tight font-semibold wrap-anywhere sm:col-span-1 sm:col-start-2 sm:text-xl">
            {listing.title}
          </h3>
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black/25 sm:col-start-1 sm:row-span-2 sm:row-start-1">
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
          <div className="min-w-0 space-y-1.5 pb-10 sm:col-start-2 sm:pr-24 sm:pb-0">
            <p className="text-accent text-lg leading-tight font-bold">{listingPrice(listing)}</p>
            {listing.type === 'motorcycle' && (
              <p className="flex flex-wrap gap-x-2 text-sm text-zinc-300">
                {listing.year != null && <span>{listing.year}</span>}
                {listing.mileageKm != null && <span>{formatMileage(listing.mileageKm)}</span>}
                {listing.motorcycle?.engine != null && <span>{listing.motorcycle.engine} см³</span>}
              </p>
            )}
            <p className="text-sm wrap-anywhere text-zinc-300">{listing.city}</p>
            {listing.sourceLabel && <Badge variant="source">{listing.sourceLabel[language]}</Badge>}
          </div>
        </div>
      </Link>
      <div className="absolute right-3 bottom-3 sm:right-4 sm:bottom-4">
        <ListingActions compact id={listing.id} type={listing.type} />
      </div>
    </article>
  );
}
