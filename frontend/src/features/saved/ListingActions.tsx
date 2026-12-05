import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { t } from '@/lib/language';
import { cn } from '@/lib/utils';
import { compareLimit, useSelection } from './selection';

export function ListingActions({
  id,
  type,
  compact = false,
}: {
  id: string;
  type: string;
  compact?: boolean;
}) {
  const { user, openAuthModal, loading } = useAuth();
  const { compared, toggleCompare, saved, ready, setFavorite, loadFailed, refresh } =
    useSelection();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const favorite = saved.has(id);
  const selected = compared.includes(id);
  const full = !selected && compared.length >= compareLimit;
  const saveLabel = t(favorite ? 'Убрать из избранного' : 'В избранное');
  const compareLabel = t(
    selected ? 'Убрать из сравнения' : full ? 'Уже выбраны три мотоцикла' : 'Сравнить',
  );
  const button = cn(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-zinc-950/90 text-sm text-white shadow-sm hover:border-white/50 focus-visible:outline-white disabled:opacity-55',
    compact ? 'w-11' : 'px-3',
  );
  async function save() {
    if (!user) {
      openAuthModal();
      return;
    }
    if (!ready) {
      refresh();
      return;
    }
    setBusy(true);
    setError(false);
    try {
      await setFavorite(id, !favorite);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={button}
        aria-label={saveLabel}
        title={saveLabel}
        aria-pressed={favorite}
        disabled={loading || busy || (!!user && !ready && !loadFailed)}
        onClick={() => void save()}
      >
        <svg
          viewBox="0 0 24 24"
          fill={favorite ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.7"
          className={cn('size-5', favorite && 'text-red-400')}
          aria-hidden="true"
        >
          <path d="M12 20.5 3.9 13A5.2 5.2 0 0 1 12 6.4 5.2 5.2 0 0 1 20.1 13Z" />
        </svg>
        {!compact && saveLabel}
      </button>
      {type === 'motorcycle' && (
        <button
          type="button"
          className={button}
          aria-label={compareLabel}
          title={compareLabel}
          disabled={full}
          aria-pressed={selected}
          onClick={() => toggleCompare(id)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className={cn('size-5', selected && 'text-red-400')}
          >
            <path d="M4 20h16M6 16V9m6 7V4m6 12v-5" />
          </svg>
          {!compact && compareLabel}
        </button>
      )}
      {(error || (!!user && loadFailed && !ready)) && (
        <span role="alert" className="rounded bg-zinc-950 px-2 py-1 text-xs text-red-200">
          {t('Не удалось обновить избранное. Попробуйте ещё раз.')}
        </span>
      )}
    </div>
  );
}

export function CompareShortcut() {
  const { compared } = useSelection();
  const { pathname } = useLocation();
  if (
    !compared.length ||
    !(
      /^\/(listings|search|journal)(\/|$)/.test(pathname) || ['/', '/profile/favorites'].includes(pathname)
    ) ||
    pathname === '/listings/compare' ||
    pathname === '/listings/new'
  )
    return null;
  return (
    <div className="sticky bottom-3 z-30 mx-auto w-fit max-w-full px-3 pb-[env(safe-area-inset-bottom)]">
      <Link
        to="/listings/compare"
        className="inline-flex min-h-11 items-center gap-3 rounded-full border border-white/25 bg-zinc-800 px-5 text-sm font-semibold shadow-xl hover:bg-zinc-700"
      >
        {t('Сравнение')}{' '}
        <span className="rounded-full bg-white px-2 text-zinc-900">
          {compared.length} / {compareLimit}
        </span>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
