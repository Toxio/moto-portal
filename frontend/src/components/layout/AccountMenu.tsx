import { useSelection } from '@/features/saved/selection';
import { t } from '@/lib/language';
import { ProfileAvatar } from '@/features/auth/ProfileAvatar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useMatch } from 'react-router-dom';
import { type Account } from '@/features/auth/AuthContext';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { isCommunityRoom } from '@/features/messaging/communityRooms';
import { chatLiveConnected } from '@/features/messaging/chatLive';
import { usePolling } from '@/features/messaging/usePolling';
import { getJson, requestJson } from '@/lib/api';

import { syncUnreadAppBadge } from '@/lib/pwa';
import { LanguageSwitch } from './LanguageSwitch';

export function AccountMenu({ user }: { user: Account }) {
  const { newDrops } = useSelection();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const messagesRoute = useMatch('/profile/messages');
  const showingInbox =
    !!messagesRoute && !isCommunityRoom(new URLSearchParams(location.search).get('room'));
  const updateCount = useCallback((value: number) => {
    setCount(value);
    syncUnreadAppBadge(value);
  }, []);
  useEffect(() => {
    if (!showingInbox) return;
    function receive({ detail }: WindowEventMap['la-moto:inbox-unread']) {
      if (detail.userId === user.id) updateCount(detail.count);
    }
    window.addEventListener('la-moto:inbox-unread', receive);
    return () => window.removeEventListener('la-moto:inbox-unread', receive);
  }, [showingInbox, user.id, updateCount]);
  const read = useCallback(
    async (signal: AbortSignal) => {
      const result = await getJson('/api/v1/me/conversations/unread', signal);
      if (!signal.aborted) updateCount(result.count);
    },
    [updateCount],
  );
  const { refresh } = usePolling(showingInbox ? null : read, 15000, 15000, 'unread');
  const heartbeat = useCallback(async (signal: AbortSignal) => {
    if (!document.hidden)
      await requestJson('/api/v1/me/conversations/presence', { method: 'POST', signal });
  }, []);
  usePolling(heartbeat, 45000);
  useEffect(() => {
    function onRead() {
      if (!chatLiveConnected()) refresh();
    }
    window.addEventListener('la-moto:messages-read', onRead);
    return () => window.removeEventListener('la-moto:messages-read', onRead);
  }, [refresh]);
  useEffect(() => setOpen(false), [location.key]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const badge = count > 99 ? '99+' : count;
  const item =
    'flex items-center justify-between rounded-lg px-3 py-2.5 text-sm hover:bg-white/10 focus-visible:bg-white/10';
  return (
    <div
      className="relative flex shrink-0 items-center gap-1"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <LanguageSwitch />
      <Link
        to="/profile/messages"
        aria-label={t('Сообщения, непрочитанных: ') + count}
        title={t('Сообщения')}
        className="relative grid size-10 place-items-center rounded-full hover:bg-white/10"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-current"
          strokeWidth="1.7"
        >
          <path
            strokeLinejoin="round"
            d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"
          />
          <path d="M7 9h10M7 12h7" />
        </svg>
        {count > 0 && (
          <span className="bg-accent absolute top-0 -right-1 min-w-4 rounded-full px-1 text-center text-[10px] font-bold text-white">
            {badge}
          </span>
        )}
      </Link>
      <button
        ref={trigger}
        type="button"
        aria-label={
          t('Меню профиля: ') +
          user.nickname +
          (newDrops ? ' · ' + t('Снижения цены') + ' ' + newDrops : '')
        }
        aria-expanded={open}
        aria-controls="account-navigation"
        onClick={() => setOpen(!open)}
        className="relative flex items-center gap-2 rounded-full border border-white/15 py-1 pr-2 pl-1 hover:bg-white/10"
      >
        {newDrops > 0 && (
          <span className="absolute -top-1 -right-1 rounded-full bg-emerald-300 px-1.5 text-[10px] font-bold text-zinc-950">
            {newDrops}
          </span>
        )}
        <span
          aria-hidden="true"
          className="bg-secondary grid size-8 place-items-center rounded-full"
        >
          <ProfileAvatar icon={user.bikeIcon} photo={user.avatarUrl} />
        </span>
        <span className="hidden max-w-28 truncate text-sm xl:block">{user.nickname}</span>
        <svg
          aria-hidden="true"
          className={'size-3 fill-none stroke-current ' + (open ? 'rotate-180' : '')}
          viewBox="0 0 12 12"
        >
          <path d="m2 4 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <nav
          id="account-navigation"
          aria-label={t('Личный кабинет')}
          className="bg-secondary absolute top-full right-0 mt-2 w-56 max-w-[80vw] rounded-xl border border-white/15 p-2 shadow-xl"
        >
          <div className="mb-1 truncate border-b border-white/10 px-3 py-2 font-semibold">
            {user.nickname}
          </div>
          <Link className={item} to="/profile/settings">
            {t('Мой профиль')}
          </Link>
          <Link className={item} to="/profile/listings">
            {t('Мои объявления')}
          </Link>
          <Link className={item} to="/profile/favorites">
            {t('Избранное')}
          </Link>
          {newDrops > 0 && (
            <Link className={item + ' text-emerald-300'} to="/profile/favorites?alerts=1">
              {t('Снижения цены')} · {newDrops}
            </Link>
          )}
          <Link className={item} to="/profile/messages">
            {t('Сообщения ')}
            {count > 0 && <span className="text-accent">{badge}</span>}
          </Link>
          {user.role === 'admin' && (
            <a className={item} href="/admin">
              {t('Админ-панель')}
            </a>
          )}
          <div className="mt-1 border-t border-white/10 pt-1">
            <SignOutButton />
          </div>
        </nav>
      )}
    </div>
  );
}
