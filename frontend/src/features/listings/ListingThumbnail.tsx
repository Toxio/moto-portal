import { listingThumbnailUrl } from '@/lib/listingThumbnail';

const fallback = '/listing-placeholder.svg';

export function ListingThumbnail({
  imageUrl,
  className = 'size-14 sm:size-16',
}: {
  imageUrl?: string | null;
  className?: string;
}) {
  const url = imageUrl || fallback;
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
      className={
        'shrink-0 rounded-lg border border-white/10 bg-zinc-800 object-scale-down ' + className
      }
    />
  );
}
