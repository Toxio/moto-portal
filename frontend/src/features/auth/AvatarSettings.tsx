import { t } from '@/lib/language';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ApiError, requestApi } from '@/lib/api';
import { useAuth, type Account } from './AuthContext';
import { ProfileAvatar } from './ProfileAvatar';

export function AvatarSettings({ user, onRemove }: { user: Account; onRemove: () => void }) {
  const { refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function save(file: File | null) {
    if (
      file &&
      (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
        file.size > 4 * 1024 * 1024)
    ) {
      setFeedback(t('Выберите JPEG, PNG или WebP до 4 МБ.'));
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      await requestApi(
        '/api/v1/me/avatar',
        file
          ? { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }
          : { method: 'DELETE' },
      );
      if (!file) onRemove();
      await refresh();
      setFeedback(file ? t('Фото профиля обновлено.') : t('Фото профиля удалено.'));
    } catch (error) {
      setFeedback(
        error instanceof ApiError && error.code === 'INVALID_PHOTO'
          ? error.message
          : t('Не удалось сохранить изменение. Попробуйте ещё раз.'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-2 border-y border-white/10 py-4">
      <h3 className="font-semibold">{t('Фото профиля')}</h3>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-16 place-items-center rounded-full bg-white/5 text-2xl">
          <ProfileAvatar icon={user.bikeIcon} photo={user.avatarUrl} />
        </span>
        <label className="cursor-pointer rounded-lg border border-white/20 px-3 py-2 text-sm has-focus-visible:ring-2 has-focus-visible:ring-white">
          {busy ? t('Сохраняем…') : user.avatarUrl ? t('Заменить фото') : t('Загрузить фото')}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void save(file);
            }}
          />
        </label>
        {user.avatarUrl && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void save(null)}>
            {t('Удалить фото')}
          </Button>
        )}
      </div>
      <p className="text-muted text-xs">{t('JPEG, PNG или WebP до 4 МБ.')}</p>
      {feedback && (
        <p role="status" className="text-sm">
          {feedback}
        </p>
      )}
    </section>
  );
}
