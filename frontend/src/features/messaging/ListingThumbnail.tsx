import { listingThumbnailUrl } from '@/lib/listingThumbnail';
import type { Conversation } from './api';

const fallback = '/listing-placeholder.svg';

export function ListingThumbnail({ listing }: { listing: NonNullable<Conversation['listing']> }) {
  const url = listing.imageUrl || fallback;
  const thumbnail = listingThumbnailUrl(url);
  return (
    <img
      key={thumbnail}
      src={thumbnail}
      alt=""
      loading="lazy"
      onError={({ currentTarget }) => {
        const source = currentTarget.getAttribute('src');
        if (source !== fallback)
          currentTarget.src = source === thumbnail && thumbnail !== url ? url : fallback;
      }}
      className="size-14 shrink-0 rounded-lg border border-white/10 bg-zinc-800 object-scale-down sm:size-16"
    />
  );
}
