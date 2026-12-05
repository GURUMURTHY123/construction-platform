import { createContext, useContext } from 'react';
import type { AccessLevel, ModuleName, SessionUser } from '@site/contracts';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  user: SessionUser | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  /** True when the signed-in user has at least `level` on `module`. */
  can: (module: ModuleName, level: AccessLevel) => boolean;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
