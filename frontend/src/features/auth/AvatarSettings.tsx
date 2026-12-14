import { t } from '@/lib/language';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, requestApi } from '@/lib/api';
import { useAuth, type Account } from './AuthContext';
import { ProfileAvatar } from './ProfileAvatar';

export function AvatarSettings({ user, onRemove }: { user: Account; onRemove: () => void }) {
  const { refresh, updateProfile } = useAuth();
  const [nickname, setNickname] = useState<string | null>(null);
  const [file, setFile] = useState<File>();
  const [remove, setRemove] = useState(false);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function close() {
    setNickname(null);
    setFile(undefined);
    setRemove(false);
    setError('');
    setMenu(false);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    const name = nickname?.trim();
    if (!name || busy) return;
    setBusy(true);
    setError('');
    try {
      if (file || remove) {
        const path =
          '/api/v1/me/avatar' +
          (name === user.nickname ? '' : '?' + new URLSearchParams({ nickname: name }));
        await requestApi(
          path,
          file
            ? { method: 'PUT', headers: { 'Content-Type': file.type }, body: file }
            : { method: 'DELETE' },
        );
        if (remove) onRemove();
        await refresh();
      } else await updateProfile({ nickname: name });
      close();
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'INVALID_PHOTO'
          ? err.message
          : t('Не удалось сохранить изменение. Попробуйте ещё раз.'),
      );
    } finally {
      setBusy(false);
    }
  }
  const avatar = (
    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-white/5 text-2xl">
      <ProfileAvatar icon={user.bikeIcon} photo={remove ? null : (file && preview) || user.avatarUrl} />
    </span>
  );
  if (nickname === null)
    return (
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 pb-5">
        {avatar}
        <div className="min-w-0 flex-1 wrap-anywhere">
          <strong className="text-lg">{user.nickname}</strong>
          {user.email && <p className="text-muted text-sm">{user.email}</p>}
        </div>
        <Button
          className="w-full sm:w-auto"
          variant="secondary"
          onClick={() => setNickname(user.nickname)}
        >
          {t('Редактировать профиль')}
        </Button>
      </div>
    );
  return (
    <form onSubmit={save} className="border-b border-white/10 pb-5">
      <fieldset disabled={busy} className="space-y-4">
        <div className="flex items-center gap-3">
          {avatar}
          <div>
            <Button
              type="button"
              variant="secondary"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {t('Изменить фото')}
            </Button>
            {menu && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-white/20 px-3 py-2 text-sm has-focus-visible:ring-2">
                  {t('Выбрать фото')}
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const chosen = e.target.files?.[0];
                      e.target.value = '';
                      if (!chosen) return;
                      if (
                        !chosen.size ||
                        chosen.size > 4 * 1024 * 1024 ||
                        !['image/jpeg', 'image/png', 'image/webp'].includes(chosen.type)
                      ) {
                        setError(t('Выберите JPEG, PNG или WebP до 4 МБ.'));
                        return;
                      }
                      setError('');
                      setRemove(false);
                      setFile(chosen);
                      setMenu(false);
                    }}
                  />
                </label>
                {(file || user.avatarUrl) && !remove && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setFile(undefined);
                      setRemove(Boolean(user.avatarUrl));
                      setMenu(false);
                      setError('');
                    }}
                  >
                    {t('Удалить фото')}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
        <label className="grid max-w-md gap-1 text-sm">
          {t('Ник')}
          <Input
            autoFocus
            autoComplete="nickname"
            maxLength={80}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
        </label>
        {!nickname.trim() && <p className="text-sm text-red-400">{t('Введите ник')}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!nickname.trim() || (!file && !remove && nickname.trim() === user.nickname)}
          >
            {t(busy ? 'Сохраняем…' : 'Сохранить изменения')}
          </Button>
          <Button type="button" variant="ghost" onClick={close}>
            {t('Отмена')}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
