import { cn } from '@/lib/utils';

interface CategoryThumbProps {
  imageUrl: string;
  className?: string;
}

export function CategoryThumb({ imageUrl, className }: CategoryThumbProps) {
  return (
    <div className={cn('relative aspect-video w-full overflow-hidden', className)}>
      <img
        src={imageUrl}
        alt=""
        loading="eager"
        className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
    </div>
  );
}
