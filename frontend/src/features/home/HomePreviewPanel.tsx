import { HomeBlock } from '@/features/home/HomeBlock';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/Skeleton';

export const HOME_VIEWER_HEIGHT = 272;

export function PreviewSkeleton() {
  return <Skeleton className="h-[274px] w-full rounded-xl" />;
}

export function HomePreviewPanel({
  title,
  description,
  to,
  children,
}: {
  title: string;
  description: string;
  to: string;
  children: ReactNode;
}) {
  return (
    <HomeBlock block="map" className="glass-panel min-w-0 rounded-2xl p-4 sm:p-5">
      <Link
        to={to}
        className="group focus-visible:outline-accent mb-4 flex items-center justify-between gap-3 rounded-lg"
      >
        <div>
          <h2 className="text-2xl font-bold">{title}</h2>
          <p className="mt-1 text-sm text-zinc-400">{description}</p>
        </div>
        <span
          aria-hidden="true"
          className="group-hover:border-accent/60 grid size-9 shrink-0 place-items-center rounded-full border border-white/15 text-zinc-300 group-hover:text-white"
        >
          →
        </span>
      </Link>
      {children}
    </HomeBlock>
  );
}
