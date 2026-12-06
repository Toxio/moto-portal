import { Disclosure } from '@/components/ui/Disclosure';
import { t } from '@/lib/language';
import { useAuth } from '@/features/auth/AuthContext';
import { LegacyFavorites } from './LegacyFavorites';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { RequestError } from '@/components/ui/RequestError';
import { useJournal, useModelFavorites } from '@/hooks/useJournal';

export function JournalModelsTab() {
  const TYPES = [
    { value: '', label: t('Все типы') },
    { value: 'sport', label: 'Спорт' },
    { value: 'chopper', label: t('Чоппер') },
    { value: 'touring', label: 'Турист' },
    { value: 'cruiser', label: t('Круизер') },
    { value: 'enduro', label: t('Эндуро') },
    { value: 'retro', label: 'Ретро' },
  ];

  const { user, openAuthModal } = useAuth();
  const { data, loading, error, retry } = useJournal();
  const models = data?.items;
  const {
    favorites,
    toggleFavorite,
    busy,
    failure,
    error: favoriteError,
    retry: retryFavorites,
  } = useModelFavorites();
  const [brand, setBrand] = useState('');
  const [type, setType] = useState('');
  const [minVolume, setMinVolume] = useState('');
  const [showFavorites, setShowFavorites] = useState(false);

  const brands = [...new Set((models ?? []).map((m) => m.brand))];

  const filtered = useMemo(() => {
    return (models ?? []).filter((m) => {
      if (showFavorites && !favorites.includes(m.id)) return false;
      if (brand && m.brand !== brand) return false;
      if (type && m.type !== type) return false;
      if (minVolume && m.engineVolume < Number(minVolume)) return false;
      return true;
    });
  }, [models, brand, type, minVolume, showFavorites, favorites]);

  return (
    <>
      {user && models && (
        <LegacyFavorites key={user.id} models={models} onImported={retryFavorites} />
      )}
      <Disclosure title={t('Фильтры')} preferenceKey="la-moto-journal-filters" className="mb-6">
        <div className="mb-3 flex flex-wrap items-center justify-end gap-4">
          <Button
            variant={showFavorites ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => (user ? setShowFavorites(!showFavorites) : openAuthModal())}
          >
            {t('❤️ Избранное (')}
            {favorites.length})
          </Button>
        </div>

        <div className="flex flex-wrap gap-3">
          <Select
            options={[
              { value: '', label: t('Все бренды') },
              ...brands.map((b) => ({ value: b, label: b })),
            ]}
            aria-label="Марка"
            value={brand}
            onChange={setBrand}
          />
          <Select options={TYPES} aria-label="Тип" value={type} onChange={setType} />
          <Input
            type="number"
            placeholder={t('Мин. объём см³')}
            value={minVolume}
            onChange={(e) => setMinVolume(e.target.value)}
            className="w-40"
          />
        </div>
      </Disclosure>

      {error && <RequestError message={t('Не удалось загрузить модели.')} retry={retry} />}
      {favoriteError && (
        <RequestError message={t('Не удалось загрузить избранное.')} retry={retryFavorites} />
      )}
      {failure && <p role="alert">{failure}</p>}
      {!loading && !error && !filtered.length && (
        <p role="status">
          {showFavorites ? t('Подходящих моделей в избранном нет.') : t('Модели не найдены.')}
        </p>
      )}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="aspect-[4/3]" />)
          : filtered.map((model) => (
              <Card key={model.id} className="overflow-hidden p-0">
                <Link to={`/journal/${model.id}`}>
                  <img
                    src={model.imageUrl}
                    alt={`${model.brand} ${model.model}`}
                    className="aspect-video w-full object-cover"
                    loading="lazy"
                  />
                </Link>
                <div className="p-4">
                  <div className="flex items-start justify-between">
                    <Link to={`/journal/${model.id}`}>
                      <h2 className="font-semibold">
                        {model.brand} {model.model}
                      </h2>
                    </Link>
                    <button
                      disabled={busy}
                      aria-label={t('Избранное')}
                      aria-pressed={favorites.includes(model.id)}
                      onClick={() => toggleFavorite(model.id)}
                      className="text-lg"
                    >
                      {favorites.includes(model.id) ? '❤️' : '🤍'}
                    </button>
                  </div>
                  <p className="text-muted text-sm">
                    {model.engineVolume} см³ · {model.power}
                    {t(' л.с. · ')}
                    {model.country}
                  </p>
                </div>
              </Card>
            ))}
      </div>
    </>
  );
}
