import { memo, type ComponentProps } from 'react';
import { HomeBlock } from '@/features/home/HomeBlock';
import { useLanguage } from '@/hooks/useLanguage';
import { t } from '@/lib/language';
import '@/features/home/home-promos.css';
import { HomeJournalSection } from '@/features/journal/HomeJournalSection';
import { HomeEventsSection } from '@/features/events/HomeEventsSection';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { BIKE_CATEGORIES } from '@/lib/types';
import { CategoryThumb } from '@/features/home/CategoryThumb';
import { ListingCardExposure } from '@/features/listings/ListingCardExposure';
import { HomePremiumCard } from '@/features/home/HomePremiumCard';
import { HomeMapSection } from '@/features/map/HomeMapSection';
import { GameTeaser } from '@/game';
import { RequestError } from '@/components/ui/RequestError';
import { useListingPages } from '@/hooks/useListingPages';
import { ListingProgress } from '@/features/listings/ListingProgress';
import { useHomeCategories } from '@/features/home/useHomeCategories';
import { mockImage } from '@/mocks/images';
import { Skeleton } from '@/components/ui/Skeleton';

const homeInitialListingCount = 3;
const homeLoadMoreCount = 6;

// Reserve the eight motorcycle tiles in the catalog before its first response.
const initialMotorcycleTileCount = 8;
const categoryTileSize = 'aspect-video sm:aspect-[1.65]';

export function HomePage() {
  useLanguage();

  return (
    <>
      <Helmet>
        <title>La Moto — Мотобарахолка</title>
        <meta name="description" content={t('Мотобарахолка для байкеров Украины и Европы')} />
      </Helmet>

      <HomeBlock
        block="hero"
        className="relative isolate flex min-h-64 items-center overflow-hidden bg-zinc-950 sm:min-h-[clamp(17rem,45svh,32rem)]"
      >
        <img
          src={mockImage('heroMotorcycle', 1920)}
          alt=""
          fetchPriority="high"
          className="absolute inset-0 -z-20 size-full object-cover object-[60%_42%]"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/35 via-black/60 to-black/60" />
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:py-8">
          <div className="mx-auto max-w-xl text-center">
            <h1 className="text-[clamp(3rem,6vw,5.75rem)] leading-none font-bold tracking-tight uppercase">
              La <span className="text-accent">Moto</span>
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/90 sm:text-base">
              {t('Мотоциклы, запчасти и экипировка от байкеров Украины и Европы')}
            </p>
            <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 sm:flex sm:justify-center">
              <Link
                to="/listings"
                className="bg-accent hover:bg-accent-hover shadow-accent/20 inline-flex items-center justify-center rounded-lg border border-transparent px-3 py-2 text-center text-sm font-semibold text-white shadow-lg"
              >
                {t('Смотреть объявления')}
              </Link>
              <Link
                to="/listings/new"
                className="inline-flex items-center justify-center rounded-lg border border-white/50 bg-black/35 px-3 py-2 text-center text-sm font-semibold text-white hover:bg-black/60"
              >
                {t('Подать объявление')}
              </Link>
            </div>
          </div>
        </div>
      </HomeBlock>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 pt-6 pb-12 md:gap-14 md:pb-16">
        <HomeCategoriesSection />

        <HomeListingsSection />
        <HomeEventsSection />
        <GameTeaser />
        <HomeMapSection />
        <HomeJournalSection />
      </div>
    </>
  );
}

function HomeCategoriesSection() {
  const types = useHomeCategories();
  const categoriesLoading = !types.data && !types.error;
  const categories = [
    ...(types.data?.items ?? []),
    ...BIKE_CATEGORIES.filter((c) => c.id === 'gear' || c.id === 'parts').map((c) => ({
      ...c,
      label: t(c.label),
      imageUrl: `/api/v1/category-photos/${c.id}`,
    })),
  ];

  return (
    <HomeBlock block="categories">
      <h2 className="mb-4 text-2xl font-bold">{t('Категории')}</h2>
      {types.error && (
        <RequestError message={t('Не удалось загрузить типы мотоциклов')} retry={types.retry} />
      )}
      <div
        aria-busy={categoriesLoading}
        className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8 lg:gap-3"
      >
        {categoriesLoading &&
          Array.from({ length: initialMotorcycleTileCount }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="overflow-hidden rounded-xl border border-white/15"
            >
              <Skeleton className={categoryTileSize + ' motion-reduce:animate-none'} />
            </div>
          ))}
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
            <CategoryThumb imageUrl={cat.imageUrl} className={categoryTileSize} />
            <span className="absolute inset-x-0 bottom-0 px-1.5 py-1 text-xs leading-tight font-semibold text-white sm:px-2.5 sm:py-2 sm:text-sm">
              {cat.label}
            </span>
          </Link>
        ))}
      </div>
    </HomeBlock>
  );
}

const HomeListingItem = memo(function HomeListingItem({
  listing,
}: ComponentProps<typeof HomePremiumCard>) {
  return (
    <ListingCardExposure listing={listing} placement="home">
      <HomePremiumCard listing={listing} />
    </ListingCardExposure>
  );
});

function HomeListingsSection() {
  const { data, loading, error, retry, more } = useListingPages(
    '/api/v1/listings',
    `type=motorcycle&limit=${homeInitialListingCount}`,
    undefined,
    homeLoadMoreCount,
  );
  return (
    <HomeBlock block="premium">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-2xl font-bold">{t('Объявления')}</h2>
        <Link to="/listings" className="text-accent text-sm hover:underline">
          {t('Все объявления →')}
        </Link>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 [&_.animate-fade-in]:animate-none">
        {loading && !data
          ? Array.from({ length: homeInitialListingCount }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/3]" />
            ))
          : data?.items.map((l) => <HomeListingItem key={l.id} listing={l} />)}
      </div>
      {data && (
        <ListingProgress
          allListingsHref={data.items.length > homeInitialListingCount ? '/listings' : undefined}
          autoLoad={false}
          page={data}
          loading={loading}
          failed={!!error}
          more={more}
        />
      )}
      {error && <RequestError message={t('Не удалось загрузить объявления.')} retry={retry} />}
      {data?.items.length === 0 && <p className="text-muted">{t('Объявлений пока нет.')}</p>}
    </HomeBlock>
  );
}
