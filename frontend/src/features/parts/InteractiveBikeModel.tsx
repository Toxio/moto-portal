import { t } from '@/lib/language';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBikeParts } from '@/hooks/useListings';
import { Select } from '@/components/ui/Select';
import { RequestError } from '@/components/ui/RequestError';
import { DEFAULT_SKETCHFAB_FOV, DEFAULT_SKETCHFAB_ZOOM } from '@/features/parts/sketchfab';
import { SketchfabMotoViewer } from '@/features/parts/SketchfabMotoViewer';
import { modelPartForFilter } from './partNodeMap';
import { cn } from '@/lib/utils';

interface InteractiveBikeModelProps {
  compact?: boolean;
  className?: string;
  activePart?: string | null;
  onPartSelect?: (partId: string) => void;
  linkToListings?: boolean;
  viewerHeight?: number;
  initialFov?: number;
  cameraZoom?: number;
}

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

export function InteractiveBikeModel({
  className,
  compact = false,
  activePart,
  onPartSelect,
  linkToListings = true,
  viewerHeight = 480,
  initialFov = DEFAULT_SKETCHFAB_FOV,
  cameraZoom = DEFAULT_SKETCHFAB_ZOOM,
}: InteractiveBikeModelProps) {
  const navigate = useNavigate();
  const { data, loading, error, retry } = useBikeParts();
  const bikeParts = data?.items ?? [];

  const [hoveredPart, setHoveredPart] = useState<string | null>(null);

  const highlighted = hoveredPart ?? activePart ?? null;
  function filterForModelPart(id: string) {
    if (activePart && modelPartForFilter(activePart) === id) return activePart;
    return (
      bikeParts.find((part) => part.id === id)?.id ??
      bikeParts.find((part) => modelPartForFilter(part.id) === id)?.id ??
      id
    );
  }
  const highlightedPart = highlighted ? bikeParts.find((p) => p.id === highlighted) : null;

  const handlePartClick = useCallback(
    (partId: string) => {
      if (onPartSelect) {
        onPartSelect(partId);
        return;
      }
      if (linkToListings) {
        navigate(`/listings?tab=parts&part=${encodeURIComponent(partId)}`);
      }
    },
    [linkToListings, navigate, onPartSelect],
  );

  function selectPart(partId: string) {
    setHoveredPart(null);
    handlePartClick(partId);
  }

  const showMobileSearchCta = Boolean(
    highlightedPart && linkToListings && !onPartSelect && isCoarsePointer(),
  );

  return (
    <div className={cn('relative', className)}>
      <div className="relative mx-auto max-w-4xl">
        <SketchfabMotoViewer
          height={viewerHeight}
          initialFov={initialFov}
          cameraZoom={cameraZoom}
          showAttribution={false}
          interactive
          selectedPart={modelPartForFilter(highlighted)}
          isHoveringPart={Boolean(highlighted)}
          isWholeModelHighlighted={!highlighted}
          interaction={{
            onPartHover: (id) => setHoveredPart(id ? filterForModelPart(id) : null),
            onPartSelect: (id) => {
              const part = filterForModelPart(id);
              if (onPartSelect || !isCoarsePointer()) selectPart(part);
              else setHoveredPart(part);
            },
          }}
        />

        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 rounded-b-xl bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pt-10 pb-3 text-center transition-opacity duration-150',
            highlighted ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
          aria-hidden={!highlighted}
        >
          {highlightedPart && (
            <>
              {showMobileSearchCta ? (
                <button
                  type="button"
                  onClick={() => handlePartClick(highlightedPart.id)}
                  className="text-accent pointer-events-auto text-sm font-medium underline-offset-2 hover:underline"
                >
                  {highlightedPart.name}
                  {t(' — нажмите для поиска')}
                </button>
              ) : (
                <p className="text-accent text-sm font-medium">
                  {highlightedPart.name}
                  {linkToListings && !onPartSelect && t(' — кликните для поиска')}
                </p>
              )}
              <p className="text-muted mt-0.5 text-xs">{highlightedPart.description}</p>
            </>
          )}
        </div>
      </div>

      {!compact && (
        <p className="text-muted mt-3 text-center text-sm">
          <span className="hidden sm:inline">
            {t('Наведите на деталь в модели или выберите кнопкой ниже')}
          </span>
          <span className="sm:hidden">
            {t('Нажмите на деталь в модели или выберите кнопкой ниже')}
          </span>
        </p>
      )}

      {loading && (
        <p role="status" className="text-muted text-sm">
          {t('Загружаем детали…')}
        </p>
      )}
      {error && (
        <RequestError message={t('Не удалось загрузить справочник деталей.')} retry={retry} />
      )}
      {data?.items.length === 0 && (
        <p className="text-muted text-sm">{t('Справочник деталей пока пуст.')}</p>
      )}
      {compact ? (
        bikeParts.length > 0 && (
          <div className="mt-3">
            <Select
              aria-label={t('Найти объявления по детали')}
              value=""
              options={[
                { value: '', label: t('Найти объявления по детали') },
                ...bikeParts.map((p) => ({ value: p.id, label: p.name })),
              ]}
              onChange={(id) => {
                if (id) selectPart(id);
              }}
            />
          </div>
        )
      ) : (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {bikeParts.map((part) => (
            <button
              key={part.id}
              type="button"
              aria-pressed={activePart === part.id}
              onClick={() => selectPart(part.id)}
              onMouseEnter={() => setHoveredPart(part.id)}
              onMouseLeave={() => setHoveredPart(null)}
              onFocus={() => setHoveredPart(part.id)}
              onBlur={() => setHoveredPart(null)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                (activePart === part.id || hoveredPart === part.id) &&
                  'border-accent bg-accent/20 text-white shadow-[0_0_12px_rgba(220,38,38,0.4)]',
                activePart !== part.id &&
                  hoveredPart !== part.id &&
                  'text-muted hover:border-accent/50 border-white/10 bg-white/5 hover:text-white',
              )}
            >
              {part.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
