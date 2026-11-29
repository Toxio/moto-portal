import type { Conversation } from './api';

const fallback = '/listing-placeholder.svg';

export function ListingThumbnail({ listing }: { listing: Conversation['listing'] }) {
  return (
    <img
      src={listing.imageUrl || fallback}
      alt=""
      loading="lazy"
      onError={(event) => {
        if (event.currentTarget.getAttribute('src') !== fallback)
          event.currentTarget.src = fallback;
      }}
      className="size-14 shrink-0 rounded-lg border border-white/10 bg-zinc-800 object-cover sm:size-16"
    />
  );
}
