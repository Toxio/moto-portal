import { lazy, Suspense, useState, useRef, useEffect } from 'react';
import {
  HOME_VIEWER_HEIGHT,
  HomePreviewPanel,
  PreviewSkeleton,
} from '@/features/home/HomePreviewPanel';

const BikersMap = lazy(() =>
  import('@/features/map/BikersMap').then((m) => ({ default: m.BikersMap })),
);

export function HomeMapSection() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '200px',
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <HomePreviewPanel
      title="Байкеры онлайн"
      description="Киев и область · приблизительные позиции"
      to="/map"
    >
      <div ref={ref}>
        {visible ? (
          <Suspense fallback={<PreviewSkeleton />}>
            <BikersMap
              height={HOME_VIEWER_HEIGHT}
              showControls={false}
              onlineOnly
              defaultRegion="Киев и область"
            />
          </Suspense>
        ) : (
          <PreviewSkeleton />
        )}
      </div>
    </HomePreviewPanel>
  );
}
