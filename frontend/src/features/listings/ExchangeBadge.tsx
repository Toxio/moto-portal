import { t } from '@/lib/language';

export function ExchangeBadge({
  details,
}: {
  details?: { deal?: string; terms?: readonly string[] } | null;
}) {
  if (details?.deal !== 'Обмен' && !details?.terms?.includes('Возможен обмен')) return null;
  return (
    <span
      title={t('Возможен обмен')}
      className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-400/10 px-1.5 py-0.5 text-xs leading-4 font-medium whitespace-nowrap text-emerald-300"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3.5"
      >
        <path d="M2 5h11m-3-3 3 3-3 3M14 11H3m3-3-3 3 3 3" />
      </svg>
      {t('Обмен')}
    </span>
  );
}
