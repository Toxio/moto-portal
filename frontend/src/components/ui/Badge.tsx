import { cn } from '@/lib/utils';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'premium' | 'source';
  className?: string;
}

export function Badge({ children, variant = 'default', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        variant === 'default' && 'bg-white/10 text-white',
        variant === 'premium' &&
          'gap-1.5 bg-amber-300 px-3 py-1 font-bold tracking-wide text-zinc-950 uppercase shadow-md ring-1 ring-black/20',
        variant === 'source' && 'bg-secondary text-muted',
        className,
      )}
    >
      {variant === 'premium' && (
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="size-3.5 shrink-0"
        >
          <path d="m10 1.5 2.55 5.2 5.74.83-4.15 4.04.98 5.72L10 14.59l-5.12 2.7.98-5.72L1.71 7.53l5.74-.83z" />
        </svg>
      )}
      {children}
    </span>
  );
}
