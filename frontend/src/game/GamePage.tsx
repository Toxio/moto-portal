import { usePageAnalytics } from '@/hooks/usePageAnalytics';
import { t } from '@/lib/language';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { MotoRideGame } from './MotoRideGame';
import './game.css';

export function GamePage() {
  usePageAnalytics();
  return (
    <div className="moto-game flex min-h-svh flex-col bg-[#090c13] text-white">
      <Helmet>
        <title>{t('La Moto Ride — мини-игра')}</title>
        <meta
          name="description"
          content={t('16-bit мини-игра: объезжай машины, полицию и ямы, жги вилли, собирай бонусы')}
        />
      </Helmet>

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link to="/" className="text-sm text-white/80 transition hover:text-white">
          {t('На главную')}
        </Link>
        <p className="text-sm tracking-wide uppercase">
          La <span className="text-accent">Moto</span> Ride
        </p>
        <span className="text-muted hidden text-xs sm:inline">P / ESC — пауза</span>
      </header>

      <div className="mx-auto flex w-full max-w-6xl items-end justify-between gap-4 px-4 pt-6 pb-5">
        <div>
          <p className="mb-2 text-[10px] tracking-[0.3em] text-amber-300 uppercase">
            La Moto Arcade / 01
          </p>
          <h1 className="text-3xl font-black tracking-tight sm:text-5xl">
            {t('Киев. Скорость. ')}
            <span className="text-amber-300">{t('Вилли.')}</span>
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-400">
            {t(
              'Обходи патрули, перепрыгивай ямы и держи баланс. Этот город запомнит твой лучший заезд.',
            )}
          </p>
        </div>
        <span className="hidden shrink-0 border border-amber-300/25 px-3 py-2 font-mono text-xs text-amber-300 sm:block">
          16-BIT RIDE
        </span>
      </div>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 pb-8">
        <MotoRideGame />
      </main>
    </div>
  );
}
