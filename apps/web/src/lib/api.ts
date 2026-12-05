import type { AuthTokens } from '@site/contracts';
import { tokenStore } from './token-store';

export { tokenStore };

export const API_BASE = '/api/v1';

/** Every failed request becomes one of these, matching the server's `{ error: {...} }` envelope. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestOptions {
  /** Extra headers, e.g. `Idempotency-Key` or `X-Client-Mutation-Id`. */
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Query-string params; undefined and empty values are dropped. */
  query?: QueryParams;
  /** Set to false for public endpoints (login): no bearer token and no refresh-and-retry. */
  auth?: boolean;
}

type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue>;

/** Builds "?a=1&b=2", leaving out undefined, null and empty-string values. Returns '' if empty. */
export function buildQuery(params: QueryParams = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

// ---- session expiry and token refresh

let sessionExpiredHandler: (() => void) | null = null;

/** Registers what happens when a session cannot be refreshed (AuthProvider sends you to login). */
export function setOnSessionExpired(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Exchanges the refresh token for a new pair. Concurrent callers share one network request,
 * which matters because refresh tokens rotate: a second request with the old token would fail.
 * Resolves false when the server rejects the token; throws ApiError(0) on network failure.
 */
export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= performRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function performRefresh(): Promise<boolean> {
  const refreshToken = tokenStore.getRefreshToken();
  if (!refreshToken) return false;
  const response = await sendFetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok) return false;
  const tokens = (await response.json()) as AuthTokens;
  tokenStore.set(tokens.accessToken, tokens.refreshToken);
  return true;
}

function expireSession(): void {
  tokenStore.clear();
  sessionExpiredHandler?.();
}

// ---- requests

/** fetch(), but a network failure surfaces as an ApiError instead of a bare TypeError. */
async function sendFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  }
}

function attempt(method: string, path: string, body: unknown, options: RequestOptions) {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.getAccessToken();
  if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  return sendFetch(`${API_BASE}${path}${buildQuery(options.query)}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: options.signal,
  });
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data: unknown = text ? safeJson(text) : undefined;
  if (response.ok) return data as T;

  const envelope = (data as { error?: { code?: string; message?: string; details?: unknown } })
    ?.error;
  throw new ApiError(
    response.status,
    envelope?.code ?? 'UNKNOWN_ERROR',
    envelope?.message ?? `Request failed with status ${response.status}`,
    envelope?.details,
  );
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function request<T>(
  method: string,
  path: string,
  body: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const tokenSent = tokenStore.getAccessToken();
  const response = await attempt(method, path, body, options);

  if (response.status !== 401 || options.auth === false) return parseResponse<T>(response);

  // The access token expired. If another request already refreshed it while ours was in
  // flight, just retry; otherwise refresh once (shared with any concurrent 401s) and retry.
  const alreadyRefreshed = tokenStore.getAccessToken() !== tokenSent && tokenSent !== null;
  if (!alreadyRefreshed) {
    const refreshed = await refreshSession();
    if (!refreshed) {
      expireSession();
      return parseResponse<T>(response);
    }
  }
  return parseResponse<T>(await attempt(method, path, body, options));
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, body, options),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>('DELETE', path, undefined, options),
};
