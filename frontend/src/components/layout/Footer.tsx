import { Link } from 'react-router-dom';
import { SupportForm } from './SupportForm';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-white/10 bg-[#141416]">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <img src="/header-garland.svg" alt="La Moto" width="82" height="28" />
          </Link>
          <div className="flex flex-wrap items-center gap-x-5">
            <SupportForm />
            <a
              className="inline-flex min-h-11 items-center text-sm text-zinc-400 underline-offset-4 hover:text-white hover:underline"
              href="mailto:support@lamoto.com.ua"
            >
              support@lamoto.com.ua
            </a>
          </div>
        </div>
        <div className="grid gap-1 py-2 text-center text-xs text-zinc-400">
          <p>© 2026 La Moto.</p>
          <p>
            Developed by{' '}
            <a
              href="https://www.itgenius.com.ua/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline-offset-4 hover:underline"
            >
              IT Genius
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
