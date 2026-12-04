import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Disclosure({
  title,
  children,
  className,
  initiallyOpen,
  onToggle,
  preferenceKey,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  initiallyOpen?: boolean;
  preferenceKey?: string;
  onToggle?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(() => {
    if (preferenceKey) {
      try {
        const saved = localStorage.getItem(preferenceKey);
        if (saved !== null) return saved === 'open';
      } catch {
        // Storage can be unavailable in private browsing.
      }
    }
    return initiallyOpen ?? false;
  });
  return (
    <details
      open={preferenceKey ? open : initiallyOpen}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (preferenceKey) {
          setOpen(next);
          try {
            localStorage.setItem(preferenceKey, next ? 'open' : 'closed');
          } catch {
            // The native disclosure still works without persistent storage.
          }
        }
        onToggle?.(next);
      }}
      className={cn('group/disclosure glass-panel rounded-xl', className)}
    >
      <summary className="focus-visible:outline-accent flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-4 py-3 font-semibold transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-5 [&::-webkit-details-marker]:hidden">
        {title}
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full border border-white/15 bg-white/5 text-zinc-300 group-open/disclosure:text-white"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="group-open/disclosure:rotate-180 motion-safe:transition-transform"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="mx-4 border-t border-white/10 py-4 sm:mx-5">{children}</div>
    </details>
  );
}
