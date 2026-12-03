import { locale, setLanguage } from '@/lib/language';
import { cn } from '@/lib/utils';
export function LanguageSwitch() {
  return (
    <div
      role="group"
      aria-label={locale === 'uk' ? 'Мова сайту' : 'Язык сайта'}
      className="flex items-center rounded-full border border-white/15 p-0.5"
    >
      {(['uk', 'ru'] as const).map((language) => (
        <button
          key={language}
          type="button"
          lang={language}
          aria-label={language === 'uk' ? 'Українська' : 'Русский'}
          aria-pressed={language === locale}
          onClick={() => setLanguage(language)}
          className={cn(
            'min-h-8 rounded-full px-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-white sm:px-2',
            language === locale ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white',
          )}
        >
          {language === 'uk' ? 'Укр' : 'Рус'}
        </button>
      ))}
    </div>
  );
}
