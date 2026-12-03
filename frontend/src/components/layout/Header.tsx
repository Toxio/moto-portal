import { t } from '@/lib/language';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { DISABLED_NAV_ITEMS, NAV_ITEMS } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { AccountMenu } from './AccountMenu';
import { useAuth } from '@/features/auth/AuthContext';

import { LanguageSwitch } from './LanguageSwitch';

function DisabledNavItems() {
  return DISABLED_NAV_ITEMS.map(({ to, label }) => (
    <span
      key={to}
      role="link"
      aria-disabled="true"
      title={t('Раздел в разработке')}
      className="cursor-not-allowed rounded-lg px-3 py-2 text-sm text-white/40"
    >
      {label}
    </span>
  ));
}

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const { loading, user, openAuthModal } = useAuth();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (search.trim()) {
      navigate(`/search?q=${encodeURIComponent(search.trim())}`);
      setSearch('');
      setMobileOpen(false);
    }
  };

  return (
    <header className="bg-primary/90 sticky top-0 z-40 border-b border-white/10 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center gap-1 px-2 py-3 sm:gap-3 sm:px-4">
        <Link to="/" className="shrink-0 text-xl font-bold text-white">
          La <span className="text-accent">Moto</span>
        </Link>

        <form
          onSubmit={handleSearch}
          className="hidden min-w-0 flex-1 md:block md:max-w-sm lg:max-w-md"
        >
          <Input
            placeholder={t('Поиск...')}
            type="search"
            aria-label={t('Поиск по порталу')}
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </form>

        <nav className="hidden items-center gap-1 xl:flex">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-2 text-sm transition',
                  isActive ? 'bg-accent/20 text-accent' : 'text-muted hover:text-white',
                )
              }
            >
              {t(item.label)}
            </NavLink>
          ))}
          <DisabledNavItems />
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
            className="text-muted rounded-lg p-2 hover:bg-white/5 xl:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? '✕' : '☰'}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 px-4 py-4 xl:hidden">
          <form onSubmit={handleSearch} className="mb-4">
            <Input
              placeholder={t('Поиск...')}
              type="search"
              aria-label={t('Поиск по порталу')}
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </form>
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
            <DisabledNavItems />
          </nav>
        </div>
      )}
    </header>
  );
}
