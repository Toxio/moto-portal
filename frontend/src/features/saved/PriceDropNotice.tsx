import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { t } from '@/lib/language';
import { useAuth } from '@/features/auth/AuthContext';
import { useSelection } from './selection';

export function PriceDropNotice() {
  const { user } = useAuth();
  return user ? <AccountNotice key={user.id} userId={user.id} /> : null;
}
function AccountNotice({ userId }: { userId: string }) {
  const { saved, newDrops } = useSelection();
  const { pathname } = useLocation();
  const key = 'la-moto-price-notice:' + userId;
  const [dismissed, setDismissed] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? '{}') ?? {};
    } catch {
      return {};
    }
  });
  const drops = [...saved].filter(([, v]) => v > 0);
  if (
    !newDrops ||
    pathname === '/profile/favorites' ||
    !drops.some(([id, v]) => dismissed[id] !== v)
  )
    return null;
  function dismiss() {
    const next = Object.fromEntries(drops);
    setDismissed(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Keep dismissed for this visit. */
    }
  }
  return (
    <aside
      aria-label={t('Снижения цены')}
      className="border-b border-emerald-400/25 bg-emerald-950 text-emerald-100"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4">
        <Link
          to="/profile/favorites?alerts=1"
          className="flex min-h-11 items-center gap-2 py-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          <span aria-hidden="true">↘</span>
          {t('Снижение цены в избранном')} · {newDrops}
          <span aria-hidden="true">→</span>
        </Link>
        <button
          type="button"
          aria-label={t('Скрыть уведомление')}
          className="size-11 shrink-0 rounded-lg text-xl hover:bg-white/10"
          onClick={dismiss}
        >
          ×
        </button>
      </div>
    </aside>
  );
}
