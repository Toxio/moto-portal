import { lazy, Suspense } from 'react';
import {
  HOME_VIEWER_HEIGHT,
  HomePreviewPanel,
  PreviewSkeleton,
} from '@/features/home/HomePreviewPanel';

const InteractiveBikeModel = lazy(() =>
  import('@/features/parts/InteractiveBikeModel').then((m) => ({
    default: m.InteractiveBikeModel,
  })),
);

export function HomePartsPreview() {
  return (
    <HomePreviewPanel
      title="3D-модель и запчасти"
      description="Поиск объявлений по детали мотоцикла"
      to="/models"
    >
      <Suspense fallback={<PreviewSkeleton />}>
        <InteractiveBikeModel compact viewerHeight={HOME_VIEWER_HEIGHT} cameraZoom={1.1} />
      </Suspense>
    </HomePreviewPanel>
  );
}
