import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import '@/features/home/home-promos.css';
import { HomeJournalSection } from '@/features/journal/HomeJournalSection';
import { HomeEventsSection } from '@/features/events/HomeEventsSection';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { BIKE_CATEGORIES } from '@/lib/types';
import { CategoryThumb } from '@/features/home/CategoryThumb';
import { ListingCard } from '@/features/listings/ListingCard';
import { HomeMapSection } from '@/features/map/HomeMapSection';
import { GameTeaser } from '@/game';
import { RequestError } from '@/components/ui/RequestError';
import { useListingPages } from '@/hooks/useListingPages';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { useApiGet } from '@/hooks/useApiGet';
import { mockCategoryImage, mockImage } from '@/mocks/images';
import { Skeleton } from '@/components/ui/Skeleton';

export function HomePage() {
  useLanguage();
  const types = useApiGet('/api/v1/motorcycle-types/with-images');
  const categories = [
    ...(types.data?.items ?? []),
    ...BIKE_CATEGORIES.filter((c) => c.id === 'gear' || c.id === 'parts').map((c) => ({
      ...c,
      label: t(c.label),
      imageUrl: mockCategoryImage(c.id),
    })),
  ];
  const { data, loading, error, retry, more } = useListingPages(
    '/api/v1/listings',
    'isPremium=true&limit=4',
  );

  return (
    <>
      <Helmet>
        <title>La Moto — Мотобарахолка</title>
        <meta name="description" content={t('Мотобарахолка для байкеров Украины и Европы')} />
      </Helmet>

      <section className="relative isolate overflow-hidden pb-8 md:max-h-[980px] md:min-h-[max(640px,100svh)] md:pb-0">
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat md:hidden"
            style={{
              backgroundImage: `url(${mockImage('heroMotorcycle', 1920)})`,
            }}
            aria-hidden
          />
          <img
            src={mockImage('heroMotorcycle', 2400)}
            alt=""
            aria-hidden
            className="absolute inset-0 hidden h-full w-full origin-[50%_56%] scale-100 object-cover object-[50%_56%] md:block"
          />
        </div>
        <div className="absolute inset-0 bg-black/55 md:bg-black/20" />
        <div className="from-primary/70 via-primary/35 absolute inset-0 bg-gradient-to-b to-transparent md:hidden" />
        <div className="from-primary via-primary/75 absolute inset-0 hidden bg-gradient-to-t from-15% via-45% to-transparent md:block" />
        <div className="from-primary absolute inset-x-0 bottom-0 hidden h-24 bg-gradient-to-t to-transparent md:block" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pt-[5.5rem] md:absolute md:inset-x-0 md:top-[32%] md:pt-0 lg:top-[36%]">
          <div className="animate-fade-in mx-auto max-w-2xl text-center">
            <div className="mb-5 flex items-center justify-center gap-3">
              <span className="bg-accent h-px w-6 sm:w-10" aria-hidden />
              <p className="text-accent max-w-xs text-sm font-medium tracking-wide sm:max-w-none md:text-base">
                {t('Больше чем просто мотобарахолка')}
              </p>
              <span className="bg-accent h-px w-6 sm:w-10" aria-hidden />
            </div>

            <h1 className="mb-4 text-[clamp(2.75rem,12vw,7rem)] leading-[0.88] font-bold tracking-[-0.03em] uppercase md:mb-5">
              <span className="text-white">La </span>
              <span className="text-accent drop-shadow-[0_0_42px_rgba(220,38,38,0.5)]">Moto</span>
            </h1>

            <p className="mx-auto mb-6 max-w-lg text-sm leading-relaxed font-light text-white/75 md:mb-9 md:text-lg">
              {t('Мотоциклы, запчасти и экипировка от байкеров Украины и Европы')}
            </p>

            <div className="mx-auto grid w-full max-w-72 auto-rows-fr gap-3 sm:flex sm:max-w-none sm:justify-center sm:gap-4">
              <Link
                to="/listings"
                className="bg-accent hover:bg-accent-hover shadow-accent/20 inline-flex items-center justify-center rounded-full border border-transparent px-7 py-3 font-semibold text-white shadow-lg"
              >
                {t('Смотреть объявления')}
              </Link>
              <Link
                to="/listings/new"
                className="border-accent text-accent hover:bg-accent/10 inline-flex items-center justify-center rounded-full border px-7 py-3 font-semibold"
              >
                {t('Подать объявление')}
              </Link>
            </div>
            <Link
              to="/search/dialog"
              className="mt-5 inline-block text-sm text-white underline decoration-white/50 underline-offset-4 hover:decoration-white"
            >
              {t('Подобрать объявление в диалоге →')}
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 pt-6 pb-12 md:gap-14 md:pb-16">
        <section>
          <h2 className="mb-4 text-2xl font-bold">{t('Категории')}</h2>
          {types.error && (
            <RequestError message={t('Не удалось загрузить типы мотоциклов')} retry={types.retry} />
          )}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={
                  cat.id === 'gear' || cat.id === 'parts'
                    ? `/listings?tab=${cat.id === 'gear' ? 'gear' : 'parts'}`
                    : `/listings?category=${cat.id}`
                }
                className="group bg-secondary hover:border-accent/65 focus-visible:outline-accent relative isolate overflow-hidden rounded-xl border border-white/15 transition-colors"
              >
                <CategoryThumb imageUrl={cat.imageUrl} />
                <span className="absolute inset-x-0 bottom-0 px-3 py-2.5 text-sm font-semibold text-white sm:px-4 sm:py-3 sm:text-base">
                  {cat.label}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-2xl font-bold">{t('Premium объявления')}</h2>
            <Link to="/listings" className="text-accent text-sm hover:underline">
              {t('Все объявления →')}
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {loading && !data
              ? Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 sm:aspect-video sm:h-auto" />
                ))
              : data?.items.map((l) => <ListingCard key={l.id} listing={l} compact />)}
          </div>
          {data && <ListingProgress page={data} loading={loading} failed={!!error} more={more} />}
          {error && (
            <RequestError message={t('Не удалось загрузить премиум-объявления.')} retry={retry} />
          )}
          {data?.items.length === 0 && (
            <p className="text-muted">{t('Премиум-объявлений пока нет.')}</p>
          )}
        </section>
        <HomeEventsSection />
        <GameTeaser />
        <HomeMapSection />
        <HomeJournalSection />
      </div>
    </>
  );
}
