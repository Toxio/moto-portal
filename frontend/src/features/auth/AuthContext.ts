import { createContext, useContext } from 'react';
import type { operations } from '@/generated/api';
import type { ResponseBody } from '@/lib/api';

export type Account = NonNullable<ResponseBody<'/api/v1/me'>['user']>;
export type ProfileUpdate = Partial<
  Pick<
    Account,
    | 'nickname'
    | 'allowTelegram'
    | 'allowViber'
    | 'contactName'
    | 'phone'
    | 'city'
    | 'bikeIcon'
    | 'mapRegion'
    | 'bikeType'
    | 'useAvatarOnMap'
    | 'allowMapMessages'
  >
>;
export type DevPersona =
  operations['devLogin']['requestBody']['content']['application/json']['persona'];
export type LoginFields =
  operations['loginWithPassword']['requestBody']['content']['application/json'];
export type RegistrationFields =
  operations['registerPasswordAccount']['requestBody']['content']['application/json'];

interface AuthContextValue {
  user: Account | null;
  loading: boolean;
  unavailable: boolean;
  refresh: () => Promise<void>;
  loginDev: (persona: DevPersona) => Promise<void>;
  login: (fields: LoginFields) => Promise<void>;
  register: (fields: RegistrationFields) => Promise<void>;
  updateProfile: (fields: ProfileUpdate) => Promise<void>;
  logout: () => Promise<void>;
  showAuthModal: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
