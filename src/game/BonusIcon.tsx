import bonusSheetUrl from './assets/sprites/bonus-sheet.png';
import { BONUS_FRAMES } from './assetFrames';

export function BonusIcon({
  kind,
  className = '',
}: {
  kind: keyof typeof BONUS_FRAMES;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`bonus-icon ${className}`}
      width="28"
      height="28"
      viewBox={BONUS_FRAMES[kind].join(' ')}
      style={{ overflow: 'hidden', imageRendering: 'pixelated' }}
    >
      <image href={bonusSheetUrl} width="2048" height="768" />
    </svg>
  );
}
