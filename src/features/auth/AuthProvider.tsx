import { useState, useCallback } from 'react';
import type { User } from '@/lib/types';
import { getFromStorage, setToStorage } from '@/lib/utils';
import { AuthContext } from './AuthContext';
import { mockUser } from '@/mocks/users';

const AUTH_KEY = 'la-moto-user';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState(() => getFromStorage<User | null>(AUTH_KEY, null));
  const [showAuthModal, setShowAuthModal] = useState(false);

  const login = useCallback((provider: User['provider']) => {
    const loggedIn = { ...mockUser, provider };
    setUser(loggedIn);
    setToStorage(AUTH_KEY, loggedIn);
    setShowAuthModal(false);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    localStorage.removeItem(AUTH_KEY);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        login,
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
