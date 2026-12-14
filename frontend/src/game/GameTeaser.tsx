import { HomeBlock } from '@/features/home/HomeBlock';
import { t } from '@/lib/language';
import { Link } from 'react-router-dom';
import widePoster from './assets/kyiv-ride-banner.webp';
import poster from './assets/kyiv-ride-poster.webp';
import './ride-cover.css';
import { GAME_PATH } from './constants';

export function GameTeaser() {
  return (
    <HomeBlock block="game" className="home-promo-section min-w-0">
      <h2 className="mb-4 text-2xl font-bold">{t('Мини-игра')}</h2>
      <div className="home-promo-cover relative isolate overflow-hidden rounded-xl border border-white/10 bg-[#041820] sm:aspect-[2.6/1] lg:aspect-auto">
        <picture className="relative block h-44 sm:absolute sm:inset-0 sm:h-auto">
          <source media="(min-width: 64rem)" srcSet={widePoster} />
          <img className="ride-cover" src={poster} alt="" loading="lazy" draggable={false} />
        </picture>
        <div className="relative flex flex-col items-start p-5 sm:h-full sm:w-[42%] sm:justify-end sm:p-8 lg:justify-center lg:px-7 lg:py-2">
          <h3 className="mb-2 text-3xl font-bold tracking-tight uppercase sm:text-4xl lg:mb-1 lg:text-3xl">
            La Moto Ride
          </h3>
          <p className="mb-5 max-w-md text-sm leading-relaxed text-white/75 lg:mb-2 lg:leading-tight lg:text-white">
            {t('Промчись по набережной Киева, перепрыгивай препятствия и держи вилли.')}
          </p>
          <Link
            to={GAME_PATH}
            className="bg-accent hover:bg-accent-hover inline-flex w-fit items-center rounded-full px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-red-600/20 lg:py-2"
          >
            {t('Играть')}
          </Link>
        </div>
      </div>
    </HomeBlock>
  );
}
