import { Link } from 'react-router-dom';
import { t } from '@/lib/language';
import { SupportForm } from './SupportForm';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-white/10 bg-[#141416]">
      <div className="mx-auto max-w-7xl px-4">
        <div className="flex flex-col gap-5 py-6 md:flex-row md:items-center md:justify-between md:gap-8 md:py-7">
          <div className="grid gap-1">
            <Link
              to="/"
              className="w-fit rounded focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              <img src="/header-garland.svg" alt="La Moto" width="91" height="31" />
            </Link>
            <p className="text-sm leading-relaxed text-zinc-400">
              {t('Мотобарахолка для байкеров Украины и Европы')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <SupportForm />
            <a
              className="inline-flex min-h-11 items-center rounded text-sm text-zinc-300 underline decoration-zinc-600 underline-offset-4 hover:text-white"
              href="mailto:support@lamoto.com.ua"
            >
              support@lamoto.com.ua
            </a>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/10 py-4 text-xs text-zinc-400">
          <span>© 2026 La Moto</span>
          <span>
            Developed by{' '}
            <a
              href="https://www.itgenius.com.ua/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-300 hover:text-white hover:underline"
            >
              IT Genius
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
