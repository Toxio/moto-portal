import { Link } from 'react-router-dom';
import preview from './assets/preview.jpg';
import { GAME_PATH } from './constants';

export function GameTeaser() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-12">
      <h2 className="mb-6 text-2xl font-bold">Мини-игра</h2>
      <div className="relative overflow-hidden rounded-xl border border-white/10">
        <img
          src={preview}
          alt="La Moto Ride — 16-bit мини-игра про мотоциклиста"
          className="h-56 w-full object-cover object-[50%_40%] sm:h-72 md:h-80"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25" />
        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8">
          <p className="text-accent mb-2 text-xs font-semibold tracking-[0.18em] uppercase">
            16-bit · Dendy / Sega
          </p>
          <h3 className="mb-2 text-3xl font-bold tracking-tight uppercase sm:text-4xl">
            La Moto Ride
          </h3>
          <p className="mb-5 max-w-md text-sm leading-relaxed text-white/75">
            Объезжай машины, фуры и полицию, прыгай через конусы и ямы, держи вилли — за чистый
            проезд капают бонусы.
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
