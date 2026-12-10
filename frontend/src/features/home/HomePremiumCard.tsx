import { ExchangeBadge } from '@/features/listings/ExchangeBadge';
import { useLanguage } from '@/hooks/useLanguage';
import { ListingActions } from '@/features/saved/ListingActions';
import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { cn, formatMileage, listingPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';

interface HomePremiumCardProps {
  listing: ResponseBody<'/api/v1/listings'>['items'][number];
}

export function HomePremiumCard({ listing }: HomePremiumCardProps) {
  const language = useLanguage();
  return (
    <article className="relative">
      <Link to={`/listings/${listing.id}`}>
        <Card className={cn('overflow-hidden p-0', listing.isPremium && 'premium-listing')}>
          <div className="relative aspect-[4/3] overflow-hidden">
            <img
              src={listing.imageUrl}
              alt={listing.title}
              className="h-full w-full object-scale-down"
              loading="lazy"
            />
            {listing.isPremium && (
              <Badge variant="premium" className="absolute top-2 right-2">
                Premium
              </Badge>
            )}
          </div>
          <div className="p-4">
            <h3 className="mb-1 line-clamp-1 font-semibold">{listing.title}</h3>
            <p className="text-accent mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold">
              <span>{listingPrice(listing)}</span>
              <ExchangeBadge details={listing.motorcycle} />
            </p>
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
      <div className="absolute top-2 left-2">
        <ListingActions compact id={listing.id} type={listing.type} />
      </div>
    </article>
  );
}
