import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ApiError } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { ListingCard } from '@/features/listings/ListingCard';
import { useModelFavorites, useJournalModel } from '@/hooks/useJournal';
import { RequestError } from '@/components/ui/RequestError';
import { useListings } from '@/hooks/useListings';

function RelatedListings({ brand, model }: { brand: string; model: string }) {
  const { data, loading, error, retry } = useListings({
    type: 'motorcycle',
    brand,
    model,
    limit: 4,
  });
  if (loading) return <Skeleton className="h-28" />;
  if (error)
    return <RequestError message={t('Не удалось загрузить похожие объявления.')} retry={retry} />;
  const listings = data?.items ?? [];
  if (!listings.length) return null;
  return (
    <>
      <h2 className="mb-4 font-semibold">{t('Объявления о продаже')}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from(listings.values())
          .slice(0, 4)
          .map((item) => (
            <ListingCard key={item.id} listing={item} />
          ))}
      </div>
    </>
  );
}

export function JournalModelDetailPage() {
  useLanguage();
  const { id } = useParams<{ id: string }>();
  const { data: model, loading, error, retry } = useJournalModel(id!);
  const {
    favorites,
    toggleFavorite,
    busy,
    failure,
    error: favError,
    retry: retryFav,
  } = useModelFavorites();
  if (error instanceof ApiError && error.status === 404)
    return (
      <section className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="text-2xl font-bold">{t('Модель не найдена')}</h1>
        <Link to="/journal?tab=models" className="text-accent mt-3 inline-block">
          {t('← Все модели')}
        </Link>
      </section>
    );
  if (error) return <RequestError message={t('Не удалось открыть модель.')} retry={retry} />;
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <Skeleton className="aspect-video" />
      </div>
    );
  }

  if (!model) {
    return (
      <div className="text-muted mx-auto max-w-4xl px-4 py-8 text-center">
        {t('Модель не найдена')}
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>
          {model.brand} {model.model} — La Moto
        </title>
      </Helmet>

      <div className="mx-auto max-w-4xl px-4 py-8">
        <Link
          to="/journal?tab=models"
          className="text-accent mb-4 inline-block text-sm hover:underline"
        >
          {t('← Все модели')}
        </Link>

        <div className="glass-panel overflow-hidden rounded-xl">
          <img
            src={model.imageUrl}
            alt={`${model.brand} ${model.model}`}
            className="aspect-video w-full object-cover"
          />
          <div className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <h1 className="text-2xl font-bold">
                {model.brand} {model.model} ({model.year})
              </h1>
              <Button
                disabled={busy}
                variant="outline"
                size="sm"
                onClick={() => toggleFavorite(model.id)}
              >
                {favorites.includes(model.id) ? t('❤️ В избранном') : t('🤍 В избранное')}
              </Button>
            </div>
            <p className="mb-6 max-w-prose leading-relaxed whitespace-pre-line text-zinc-300">
              {model.description}
            </p>

            <h2 className="mb-3 font-semibold">Характеристики</h2>
            <div className="mb-8 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              {Object.entries({
                Год: model.year,
                'Объём, см³': model.engineVolume,
                'Мощность, л. с.': model.power,
                Страна: model.country,
              }).map(([key, val]) => (
                <div key={key} className="rounded-lg bg-white/5 p-3">
                  <span className="text-muted">{key}</span>
                  <p className="font-medium">{val}</p>
                </div>
              ))}
            </div>

            {failure && <p role="alert">{failure}</p>}
            {favError && (
              <RequestError message={t('Не удалось загрузить избранное.')} retry={retryFav} />
            )}
            <RelatedListings brand={model.brand} model={model.model} />
          </div>
        </div>
      </div>
    </>
  );
}
