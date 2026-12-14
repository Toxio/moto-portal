import { useLanguage } from '@/hooks/useLanguage';
import { publicSection, track } from '@/lib/analytics';
import { useAuth } from '@/features/auth/AuthContext';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { Header } from '@/components/layout/Header';
import { PriceDropNotice } from '@/features/saved/PriceDropNotice';
import { CompareShortcut } from '@/features/saved/ListingActions';
import { Footer } from '@/components/layout/Footer';
import { AuthModal } from '@/features/auth/AuthModal';
import { InstallPwaPrompt } from '@/features/pwa/InstallPwaPrompt';

export function Layout() {
  useLanguage();
  const location = useLocation();
  const { user } = useAuth();
  const lastView = useRef<string | null>(null);
  const lastAccount = useRef('');
  useEffect(() => {
    const section = publicSection(location.pathname);
    if (section && lastView.current !== location.key) track('$pageview', { section });
    lastView.current = location.key;
  }, [location.key, location.pathname]);
  useEffect(() => {
    function recordAccount() {
      if (!user || document.visibilityState === 'hidden') return;
      const visit = user.id + ':' + new Date().toISOString().slice(0, 10);
      if (lastAccount.current === visit) return;
      lastAccount.current = visit;
      track('account_active');
    }
    recordAccount();
    document.addEventListener('visibilitychange', recordAccount);
    return () => document.removeEventListener('visibilitychange', recordAccount);
  }, [user, location.key]);
  const navigation = useNavigationType();
  const previous = useRef(location);
  const previousPath = previous.current.pathname;
  useLayoutEffect(() => {
    previous.current = location;
    // The catalog restores a measured card. Let the browser handle other history entries.
    history.scrollRestoration = location.pathname === '/listings' ? 'manual' : 'auto';
    if (location.pathname === '/' && navigation !== 'POP')
      window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location, navigation]);
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <PriceDropNotice />
      <main className="flex-1">
        <Outlet context={previousPath} />
        <CompareShortcut />
      </main>
      <Footer />
      <AuthModal />
      <InstallPwaPrompt />
    </div>
  );
}
