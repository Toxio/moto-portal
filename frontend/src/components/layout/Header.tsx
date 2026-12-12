import { t } from '@/lib/language';
import { Link, NavLink } from 'react-router-dom';
import { useState } from 'react';
import { NAV_ITEMS } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PortalSearch } from './PortalSearch';
import { Button } from '@/components/ui/Button';
import { AccountMenu } from './AccountMenu';
import { useAuth } from '@/features/auth/AuthContext';

import { LanguageSwitch } from './LanguageSwitch';

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { loading, user, openAuthModal } = useAuth();

  const searchProps = { value: search, onChange: setSearch, onSearch: () => setMobileOpen(false) };

  return (
    <header className="bg-primary/90 sticky top-0 z-40 border-b border-white/10 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center gap-1 px-2 py-3 sm:gap-2 sm:px-4 md:gap-1 md:px-2 lg:gap-3 lg:px-4">
        <Link to="/" className="relative shrink-0 text-xl font-bold text-white">
          <svg
            aria-hidden="true"
            viewBox="0 0 90 30"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path
              d="M1 17C0 10 4 3 8 4M20 24C25 25 27 3 35 4M49 24C57 25 58 3 65 4M80 23C86 24 90 15 89 12"
              fill="none"
              stroke="#54765e"
              strokeWidth="1.3"
            />
          </svg>
          <span className="relative">
            La <span className="text-accent">Moto</span>
          </span>
          <img
            src="/header-garland.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </Link>

        <PortalSearch {...searchProps} className="hidden max-w-md min-w-0 flex-1 md:block" />

        <nav className="hidden shrink-0 items-center whitespace-nowrap md:flex lg:gap-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-1 py-2 text-sm transition md:max-lg:text-[13px] lg:px-2 xl:px-3',
                  isActive ? 'bg-accent/20 text-accent' : 'text-muted hover:text-white',
                )
              }
            >
              {t(item.label)}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          {user ? (
            <AccountMenu key={user.id} user={user} />
          ) : (
            <>
              <LanguageSwitch />
              {loading ? (
                <span aria-hidden="true" className="h-9 w-16 rounded-lg bg-white/5" />
              ) : (
                <Button size="sm" onClick={openAuthModal}>
                  {t('Войти')}
                </Button>
              )}
            </>
          )}
          <button
            aria-label={mobileOpen ? t('Закрыть меню') : t('Открыть меню')}
            aria-expanded={mobileOpen}
            className="text-muted rounded-lg p-2 hover:bg-white/5 md:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? '✕' : '☰'}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 px-4 py-4 md:hidden">
          <PortalSearch {...searchProps} className="mb-4" />
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm',
                    isActive ? 'bg-accent/20 text-accent' : 'text-muted',
                  )
                }
              >
                {t(item.label)}
              </NavLink>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
