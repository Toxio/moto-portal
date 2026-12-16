import { t } from '@/lib/language';
import { SupportForm } from './SupportForm';

export function Footer() {
  return (
    <footer className="bg-secondary/30 mt-auto border-t border-white/10">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="grid gap-6 md:grid-cols-2 md:gap-12">
          <div>
            <h3 className="text-accent mb-2 text-lg font-bold">La Moto</h3>
            <p className="text-muted text-sm">{t('Мотобарахолка для байкеров Украины и Европы')}</p>
          </div>
          <section
            aria-label={t('Поддержка')}
            className="grid w-full max-w-md content-start gap-2 md:justify-self-end"
          >
            <h3 className="font-semibold">{t('Поддержка')}</h3>
            <a
              className="mb-1 w-fit text-sm text-white/80 underline underline-offset-4 hover:text-white"
              href="mailto:support@lamoto.com.ua"
            >
              support@lamoto.com.ua
            </a>
            <SupportForm />
          </section>
        </div>
        <p className="text-muted mt-6 text-center text-xs">© 2026 La Moto.</p>
        <p className="text-muted mt-2 text-center text-xs">
          Developed by{' '}
          <a
            href="https://www.itgenius.com.ua/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:text-accent/80 transition"
          >
            IT Genius
          </a>
        </p>
      </div>
    </footer>
  );
}
