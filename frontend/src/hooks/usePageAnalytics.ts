import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { analyticsSection, track } from '@/lib/analytics';
import { useAuth } from '@/features/auth/AuthContext';

export function usePageAnalytics() {
  const location = useLocation();
  const { user } = useAuth();
  const lastView = useRef<string | null>(null);
  const lastAccount = useRef('');
  useEffect(() => {
    const section = analyticsSection(location.pathname, location.search, Boolean(user));
    // Filter edits, pagination and draft saves stay within the same page.
    const view = section ? location.pathname + ':' + section : null;
    if (section && lastView.current !== view) track('$pageview', { section });
    lastView.current = view;
  }, [location.pathname, location.search, user]);
  useEffect(() => {
    function recordAccount() {
      if (!user || document.visibilityState === 'hidden') return;
      const visit = user.id + ':' + new Date().toISOString().slice(0, 13);
      if (lastAccount.current === visit) return;
      lastAccount.current = visit;
      track('account_active');
    }
    recordAccount();
    document.addEventListener('visibilitychange', recordAccount);
    return () => document.removeEventListener('visibilitychange', recordAccount);
  }, [user, location.key]);
}
