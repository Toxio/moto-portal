import { t } from '@/lib/language';
import type { Conversation } from './api';

type Rider = Conversation['otherUser'];

export function RiderAvatar({ user }: { user: Rider }) {
  const initials = user.nickname
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('');
  return (
    <span
      aria-hidden="true"
      className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border border-sky-300/25 bg-slate-800 font-semibold text-sky-100 sm:size-12"
    >
      {user.avatarUrl ? (
        <img src={user.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}

export function RiderStatus({ online }: { online: boolean }) {
  if (typeof online !== 'boolean') return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-zinc-300">
      <span
        aria-hidden="true"
        className={'size-2 rounded-full ' + (online ? 'bg-emerald-400' : 'bg-zinc-500')}
      />
      {online ? t('В сети') : t('Не в сети')}
    </span>
  );
}
