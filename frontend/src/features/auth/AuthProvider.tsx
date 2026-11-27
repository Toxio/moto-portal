import { useCallback, useEffect, useRef, useState } from 'react';
import { getJson, requestApi, requestJson, setCsrfToken, type ResponseBody } from '@/lib/api';
import { AuthContext, type DevPersona, type ProfileUpdate } from './AuthContext';

type SessionView = ResponseBody<'/api/v1/me'>;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionView['user']>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const revision = useRef(0);
  const accept = useCallback((session: SessionView) => {
    revision.current += 1;
    setCsrfToken(session.csrfToken);
    setUser(session.user);
    if (session.user) setShowAuthModal(false);
    setLoading(false);
    setUnavailable(false);
  }, []);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    try {
      const result = await getJson('/api/v1/me');
      if (current === revision.current) accept(result);
    } catch {
      if (current === revision.current) {
        setUnavailable(true);
        setLoading(false);
      }
    }
  }, [accept]);

  useEffect(() => {
    void refresh();
    function expired() {
      accept({ user: null, csrfToken: null });
      setShowAuthModal(true);
      void refresh();
    }
    function onFocus() {
      void refresh();
    }
    window.addEventListener('focus', onFocus);
    window.addEventListener('la-moto:session-expired', expired);
    return () => {
      revision.current += 1;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('la-moto:session-expired', expired);
    };
  }, [accept, refresh]);

  async function loginDev(persona: DevPersona) {
    accept(
      await requestJson<SessionView>('/api/v1/auth/dev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona }),
      }),
    );
  }
  async function updateProfile(fields: ProfileUpdate) {
    accept(
      await requestJson<SessionView>('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      }),
    );
  }
  async function logout() {
    await requestApi('/api/v1/auth/logout', { method: 'POST' });
    accept({ user: null, csrfToken: null });
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        unavailable,
        refresh,
        loginDev,
        updateProfile,
        logout,
        showAuthModal,
        openAuthModal: () => setShowAuthModal(true),
        closeAuthModal: () => setShowAuthModal(false),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
