import { Link } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { cn, formatMileage, formatPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';

interface ListingCardProps {
  listing: ResponseBody<'/api/v1/listings'>['items'][number];
}

export function ListingCard({ listing }: ListingCardProps) {
  return (
    <Link to={`/listings/${listing.id}`}>
      <Card className={cn('group overflow-hidden p-0', listing.isPremium && 'premium-listing')}>
        <div className="relative aspect-[4/3] overflow-hidden">
          <img
            src={listing.imageUrl}
            alt={listing.title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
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
          <p className="text-accent mb-2 text-lg font-bold">
            {formatPrice(listing.price, listing.currency)}
          </p>
          <div className="text-muted flex flex-wrap items-center gap-2 text-xs">
            {listing.type === 'motorcycle' && listing.mileageKm != null && (
              <span>{formatMileage(listing.mileageKm)}</span>
            )}
            <span>{listing.city}</span>
            {listing.source && <Badge variant="source">{listing.source.toUpperCase()}</Badge>}
          </div>
        </div>
      </Card>
    </Link>
  );
}
