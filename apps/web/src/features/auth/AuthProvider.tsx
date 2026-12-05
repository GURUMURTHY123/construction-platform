import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AccessLevel, AuthTokens, ModuleName, SessionUser } from '@site/contracts';
import { api, refreshSession, setOnSessionExpired, tokenStore } from '@/lib/api';
import { can as hasPermission } from '@/lib/permissions';
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);
  // Start as "loading" when a refresh token exists, so a reload never flashes the login page.
  const [status, setStatus] = useState<AuthStatus>(() =>
    tokenStore.getRefreshToken() ? 'loading' : 'anonymous',
  );

  const clearSession = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient]);

  // When a request discovers the session can no longer be refreshed, drop to anonymous;
  // <RequireAuth> then redirects to /login.
  useEffect(() => {
    setOnSessionExpired(clearSession);
    return () => setOnSessionExpired(null);
  }, [clearSession]);

  // Restore the session on startup: refresh the token pair, then load the current user.
  useEffect(() => {
    if (!tokenStore.getRefreshToken()) return;
    let cancelled = false;
    (async () => {
      try {
        if (!(await refreshSession())) throw new Error('refresh rejected');
        const me = await api.get<SessionUser>('/auth/me');
        if (cancelled) return;
        setUser(me);
        setStatus('authenticated');
      } catch {
        if (!cancelled) setStatus('anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await api.post<AuthTokens>('/auth/login', { email, password }, { auth: false });
    tokenStore.set(result.accessToken, result.refreshToken);
    setUser(result.user);
    setStatus('authenticated');
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = tokenStore.getRefreshToken();
    try {
      if (refreshToken) await api.post('/auth/logout', { refreshToken }, { auth: false });
    } catch {
      /* the server session may already be gone; we still sign out locally */
    }
    clearSession();
  }, [clearSession]);

  const can = useCallback(
    (module: ModuleName, level: AccessLevel) => hasPermission(user?.permissions, module, level),
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, login, logout, can }),
    [user, status, login, logout, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
