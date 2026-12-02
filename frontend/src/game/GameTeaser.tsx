import { Link } from 'react-router-dom';
import { RideCover } from './RideCover';
import { GAME_PATH } from './constants';

export function GameTeaser() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-12">
      <h2 className="mb-6 text-2xl font-bold">Мини-игра</h2>
      <div className="relative isolate overflow-hidden rounded-xl border border-white/10 bg-[#041820] sm:aspect-[2.6/1] lg:aspect-auto">
        <div className="relative h-44 sm:absolute sm:inset-0 sm:h-auto lg:left-auto lg:aspect-[1600/667] lg:[mask-image:linear-gradient(to_right,transparent,black_25%)]">
          <RideCover loading="lazy" />
        </div>
        <div className="relative flex flex-col items-start p-5 sm:h-full sm:w-[42%] sm:justify-end sm:p-8 lg:h-auto lg:min-h-72">
          <h3 className="mb-2 text-3xl font-bold tracking-tight uppercase sm:text-4xl">
            La Moto Ride
          </h3>
          <p className="mb-5 max-w-md text-sm leading-relaxed text-white/75">
            Промчись по набережной Киева, перепрыгивай препятствия и держи вилли.
          </p>
          <Link
            to={GAME_PATH}
            className="bg-accent hover:bg-accent-hover inline-flex w-fit items-center rounded-full px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-red-600/20"
          >
            Играть
          </Link>
        </div>
      </div>
    </section>
  );
}
