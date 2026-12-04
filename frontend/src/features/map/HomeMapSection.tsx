import { t } from '@/lib/language';
import { useAuth } from '@/features/auth/AuthContext';
import { profileMapRegion } from './mapDefaults';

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
  const { user } = useAuth();
  const region = profileMapRegion(user);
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
      title={t('Байкеры и мотоместа')}
      description={t(region) + t(' · позиции байкеров приблизительные')}
      to="/map"
    >
      <div ref={ref}>
        {visible ? (
          <Suspense fallback={<PreviewSkeleton />}>
            <BikersMap
              height={HOME_VIEWER_HEIGHT}
              showControls={false}
              onlineOnly
              defaultRegion={region}
            />
          </Suspense>
        ) : (
          <PreviewSkeleton />
        )}
      </div>
    </HomePreviewPanel>
  );
}
