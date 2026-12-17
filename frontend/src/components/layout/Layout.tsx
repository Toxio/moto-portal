import { useLanguage } from '@/hooks/useLanguage';
import { usePageAnalytics } from '@/hooks/usePageAnalytics';
import { useLayoutEffect, useRef } from 'react';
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
  usePageAnalytics();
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
      <div className="contents md:has-[.profile-chat-layout]:flex md:has-[.profile-chat-layout]:h-dvh md:has-[.profile-chat-layout]:flex-col">
        <Header />
        <PriceDropNotice />
        <main className="min-h-0 flex-1">
          <Outlet context={previousPath} />
          <CompareShortcut />
        </main>
      </div>
      <Footer />
      <AuthModal />
      <InstallPwaPrompt />
    </div>
  );
}
