import { useLanguage } from '@/hooks/useLanguage';
import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { cn, formatMileage, listingPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { ListingActions } from '@/features/saved/ListingActions';
import { Card } from '@/components/ui/Card';

interface ListingCardProps {
  compact?: boolean;
  catalogSearch?: string;
  listing: ResponseBody<'/api/v1/listings'>['items'][number];
}

export function ListingCard({ listing, compact = false, catalogSearch }: ListingCardProps) {
  const language = useLanguage();
  return (
    <div className="relative">
      <Link
        to={`/listings/${listing.id}`}
        state={catalogSearch === undefined ? undefined : { catalogSearch }}
      >
        <Card
          className={cn(
            'overflow-hidden p-0',
            compact && 'home-listing-card',
            listing.isPremium && 'premium-listing',
          )}
        >
          <div
            className={cn(
              'relative overflow-hidden',
              compact ? 'min-w-0 sm:aspect-video' : 'aspect-[4/3]',
            )}
          >
            <img
              src={listing.imageUrl}
              alt={listing.title}
              className={cn('h-full w-full object-scale-down', compact && 'absolute inset-0')}
              loading="lazy"
            />
            {listing.isPremium && (
              <Badge variant="premium" className="absolute top-2 right-2">
                Premium
              </Badge>
            )}
          </div>
          <div className={compact ? 'min-w-0 p-3' : 'p-4'}>
            <h3 className="mb-1 line-clamp-1 font-semibold">{listing.title}</h3>
            <p className="text-accent mb-2 text-lg font-bold">{listingPrice(listing)}</p>
            <div className="text-muted flex flex-wrap items-center gap-2 text-xs">
              {listing.type === 'motorcycle' && listing.mileageKm != null && (
                <span>{formatMileage(listing.mileageKm)}</span>
              )}
              <span>{listing.city}</span>
              {listing.sourceLabel && (
                <Badge variant="source">{listing.sourceLabel[language]}</Badge>
              )}
            </div>
          </div>
        </Card>
      </Link>
      <div className={cn('absolute top-2 left-2', compact && 'hidden sm:block')}>
        <ListingActions compact id={listing.id} type={listing.type} />
      </div>
    </div>
  );
}
