import { t } from '@/lib/language';
import { useRef, useState } from 'react';
import { useApiGet } from './useApiGet';
import { useAuth } from '@/features/auth/AuthContext';
import { requestApi } from '@/lib/api';
export function useModelFavorites() {
  const { user, openAuthModal } = useAuth();
  const { data, retry, error, loading } = useApiGet(
    '/api/v1/me/favorites/models',
    '',
    user?.id,
    !!user,
  );
  const active = useRef(false);
  const [saving, setSaving] = useState(false),
    [failure, setFailure] = useState('');
  const favorites = data?.items ?? [];
  async function toggleFavorite(id: string) {
    if (!user) {
      openAuthModal();
      return;
    }
    if (active.current || loading) return;
    active.current = true;
    setSaving(true);
    setFailure('');
    try {
      await requestApi('/api/v1/me/favorites/models/' + encodeURIComponent(id), {
        method: favorites.includes(id) ? 'DELETE' : 'PUT',
      });
      retry();
    } catch {
      setFailure(t('Не удалось изменить избранное. Попробуйте ещё раз.'));
    } finally {
      active.current = false;
      setSaving(false);
    }
  }
  return { favorites, toggleFavorite, busy: saving || loading || !!error, failure, error, retry };
}
export function useJournal() {
  return useApiGet('/api/v1/journal/models');
}
export function useJournalModel(id: string) {
  return useApiGet('/api/v1/journal/models/{id}', '', id);
}
