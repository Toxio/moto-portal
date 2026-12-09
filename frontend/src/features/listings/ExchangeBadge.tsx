import { t } from '@/lib/language';

export function ExchangeBadge({
  details,
}: {
  details?: { deal?: string; terms?: readonly string[] } | null;
}) {
  if (details?.deal !== 'Обмен' && !details?.terms?.includes('Возможен обмен')) return null;
  return (
    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-teal-400/10 px-2 py-0.5 align-middle text-xs font-medium whitespace-nowrap text-teal-300">
      <span aria-hidden="true">⇄</span>
      {t('Возможен обмен')}
    </span>
  );
}
