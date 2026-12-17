import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { t } from '@/lib/language';
import { requestJson } from '@/lib/api';
import type { Conversation } from './api';

const labels = {
  clear: 'Удалить переписку у себя',
  block: 'Заблокировать пользователя',
  unblock: 'Разблокировать пользователя',
  report: 'Пожаловаться на пользователя',
} as const;
type Action = keyof typeof labels;

export function ConversationActions({
  chat,
  refresh,
}: {
  chat: Conversation;
  refresh: () => void;
}) {
  const navigate = useNavigate();
  const [action, setAction] = useState<Action>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function submit() {
    if (!action || busy) return;
    setBusy(true);
    setStatus('');
    try {
      await requestJson('/api/v1/me/conversations/' + encodeURIComponent(chat.id) + '/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(action === 'report' && { reason: reason.trim() }) }),
      });
      if (action === 'clear') {
        window.dispatchEvent(new Event('la-moto:messages-read'));
        void navigate('/profile/messages', { replace: true });
      } else {
        setStatus(
          t(
            action === 'report'
              ? 'Жалоба отправлена модератору.'
              : action === 'block'
                ? 'Пользователь заблокирован.'
                : 'Пользователь разблокирован.',
          ),
        );
        setAction(undefined);
        setReason('');
        refresh();
      }
    } catch {
      setStatus(t('Не удалось сохранить изменение. Попробуйте ещё раз.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <details className="rounded-lg border border-white/10 px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">{t('Действия с перепиской')}</summary>
        {action ? (
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <strong>{t(labels[action])}</strong>
            {action === 'clear' && (
              <p>{t('История исчезнет у вас. У собеседника она сохранится.')}</p>
            )}
            {action === 'block' && (
              <p>{t('Вы больше не сможете писать друг другу в личных чатах.')}</p>
            )}
            {action === 'report' && (
              <label className="grid gap-1">
                {t('Причина жалобы')}
                <textarea
                  required
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="rounded border border-white/20 bg-black/30 p-2"
                />
              </label>
            )}
            <div className="flex gap-2">
              <Button
                size="sm"
                type="submit"
                disabled={busy || (action === 'report' && !reason.trim())}
              >
                {t('Подтвердить')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => setAction(undefined)}
              >
                {t('Отмена')}
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-2 grid justify-items-start">
            {(['report', chat.blockedByMe ? 'unblock' : 'block', 'clear'] as Action[]).map((a) => (
              <button
                type="button"
                key={a}
                className="min-h-10 rounded px-2 text-left hover:bg-white/10"
                onClick={() => {
                  setAction(a);
                  setStatus('');
                }}
              >
                {t(labels[a])}
              </button>
            ))}
          </div>
        )}
      </details>
      {status && (
        <p role="status" className="mt-2 text-sm">
          {status}
        </p>
      )}
    </div>
  );
}
