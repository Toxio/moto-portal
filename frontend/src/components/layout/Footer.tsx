import { Link } from 'react-router-dom';
import { SupportForm } from './SupportForm';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-white/10 bg-[#141416]">
      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 md:flex md:gap-x-8">
        <div className="flex items-center gap-2.5">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <img src="/header-garland.svg" alt="La Moto" width="82" height="28" />
          </Link>
          <span className="text-xs text-zinc-400">© 2026</span>
        </div>
        <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-x-5 md:ml-auto">
          <SupportForm />
          <a
            className="inline-flex min-h-11 items-center text-sm text-zinc-400 underline-offset-4 hover:text-white hover:underline"
            href="mailto:support@lamoto.com.ua"
          >
            support@lamoto.com.ua
          </a>
        </div>
        <span className="col-start-2 row-start-1 text-xs text-zinc-400">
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
    </footer>
  );
}
