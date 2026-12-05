const REFRESH_TOKEN_KEY = 'siteops.refreshToken';

/**
 * Where the session tokens live.
 * - The access token is short lived and only kept in memory (never written to disk).
 * - The refresh token is also copied to localStorage so a page reload can restore the session.
 *   Storage can throw (private mode, blocked cookies), so every access is wrapped and a memory
 *   copy keeps the app working for the current tab.
 */
let accessToken: string | null = null;
let memoryRefreshToken: string | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function readStoredRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeStoredRefreshToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
    else localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    /* storage unavailable: the in-memory copy still works for this tab */
  }
}

export const tokenStore = {
  getAccessToken: (): string | null => accessToken,

  getRefreshToken: (): string | null => readStoredRefreshToken() ?? memoryRefreshToken,

  /** Saves a new pair. Refresh tokens rotate, so the previous refresh token is overwritten. */
  set(access: string, refresh: string): void {
    accessToken = access;
    memoryRefreshToken = refresh;
    writeStoredRefreshToken(refresh);
    notify();
  },

  clear(): void {
    accessToken = null;
    memoryRefreshToken = null;
    writeStoredRefreshToken(null);
    notify();
  },

  /** Called whenever the tokens change (login, refresh, logout). Returns an unsubscribe. */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
