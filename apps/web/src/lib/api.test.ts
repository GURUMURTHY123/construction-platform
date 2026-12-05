import { describe, expect, it, vi } from 'vitest';
import { ApiError, api, buildQuery, setOnSessionExpired, tokenStore } from './api';
import { errorResponse, headerOf, jsonResponse, mockFetch } from '@/test/utils';

const USER = { id: '1', name: 'Asha' };

function refreshedTokens(access: string, refresh: string) {
  return jsonResponse({ accessToken: access, refreshToken: refresh, user: USER });
}

describe('api client', () => {
  it('sends the access token as a bearer header and parses JSON', async () => {
    tokenStore.set('access-1', 'refresh-1');
    const fetchMock = mockFetch(() => jsonResponse({ hello: 'world' }));

    const result = await api.get<{ hello: string }>('/projects');

    expect(result).toEqual({ hello: 'world' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/projects');
    expect(headerOf(init, 'Authorization')).toBe('Bearer access-1');
  });

  it('skips the token for public calls when auth is false', async () => {
    tokenStore.set('access-1', 'refresh-1');
    const fetchMock = mockFetch(() => jsonResponse({ ok: true }));

    await api.post('/auth/login', { email: 'a@b.test' }, { auth: false });

    expect(headerOf(fetchMock.mock.calls[0]![1], 'Authorization')).toBeUndefined();
  });

  it('sends a JSON body, custom headers and the abort signal', async () => {
    const fetchMock = mockFetch(() => jsonResponse({ id: 'x' }, 201));
    const controller = new AbortController();

    await api.post(
      '/projects',
      { name: 'Tower' },
      { headers: { 'Idempotency-Key': 'key-1' }, signal: controller.signal },
    );

    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'Tower' }));
    expect(headerOf(init, 'Content-Type')).toBe('application/json');
    expect(headerOf(init, 'Idempotency-Key')).toBe('key-1');
    expect(init.signal).toBe(controller.signal);
  });

  it('adds query params and drops empty ones', async () => {
    const fetchMock = mockFetch(() => jsonResponse({ data: [] }));

    await api.get('/projects', { query: { page: 2, status: '', city: undefined, q: 'bridge' } });

    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/projects?page=2&q=bridge');
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(api.delete('/projects/1')).resolves.toBeUndefined();
  });

  it('throws an ApiError carrying status, code, message and details', async () => {
    mockFetch(() =>
      errorResponse(409, 'VERSION_CONFLICT', 'Someone else changed this', {
        current: { version: 4 },
      }),
    );

    const error = await api.patch('/projects/1', { version: 3 }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      status: 409,
      code: 'VERSION_CONFLICT',
      message: 'Someone else changed this',
      details: { current: { version: 4 } },
    });
  });

  it('turns a network failure into an ApiError with status 0', async () => {
    mockFetch(() => {
      throw new TypeError('Failed to fetch');
    });

    await expect(api.get('/projects')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  describe('refreshing an expired access token', () => {
    it('refreshes once on 401, stores the rotated tokens and retries the request', async () => {
      tokenStore.set('expired', 'refresh-1');
      const fetchMock = mockFetch((url, init) => {
        if (url.endsWith('/auth/refresh')) return refreshedTokens('fresh', 'refresh-2');
        return headerOf(init, 'Authorization') === 'Bearer fresh'
          ? jsonResponse({ ok: true })
          : errorResponse(401, 'UNAUTHORIZED', 'Token expired');
      });

      const result = await api.get('/projects');

      expect(result).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(3); // original, refresh, retry
      expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body))).toEqual({
        refreshToken: 'refresh-1',
      });
      expect(tokenStore.getAccessToken()).toBe('fresh');
      expect(tokenStore.getRefreshToken()).toBe('refresh-2');
    });

    it('shares one refresh between concurrent 401s', async () => {
      tokenStore.set('expired', 'refresh-1');
      const fetchMock = mockFetch(async (url, init) => {
        if (url.endsWith('/auth/refresh')) {
          await new Promise((resolve) => setTimeout(resolve, 10));
          return refreshedTokens('fresh', 'refresh-2');
        }
        return headerOf(init, 'Authorization') === 'Bearer fresh'
          ? jsonResponse({ path: url })
          : errorResponse(401, 'UNAUTHORIZED', 'Token expired');
      });

      const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);

      expect(results).toHaveLength(3);
      const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).endsWith('/auth/refresh'),
      );
      expect(refreshCalls).toHaveLength(1);
    });

    it('retries without refreshing again when another request already refreshed', async () => {
      tokenStore.set('old', 'refresh-1');
      const fetchMock = mockFetch((url, init) => {
        if (url.endsWith('/auth/refresh')) return refreshedTokens('new', 'refresh-2');
        if (url.endsWith('/slow')) {
          // Simulates a 401 that arrives after somebody else already stored a new token.
          tokenStore.set('new', 'refresh-2');
          return headerOf(init, 'Authorization') === 'Bearer new'
            ? jsonResponse({ ok: true })
            : errorResponse(401, 'UNAUTHORIZED', 'Token expired');
        }
        return jsonResponse({});
      });

      await expect(api.get('/slow')).resolves.toEqual({ ok: true });

      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/refresh'))).toBe(
        false,
      );
    });

    it('calls onSessionExpired, clears the session and throws when refresh fails', async () => {
      tokenStore.set('expired', 'refresh-1');
      const onExpired = vi.fn();
      setOnSessionExpired(onExpired);
      mockFetch((url) =>
        url.endsWith('/auth/refresh')
          ? errorResponse(401, 'UNAUTHORIZED', 'Refresh token revoked')
          : errorResponse(401, 'UNAUTHORIZED', 'Token expired'),
      );

      await expect(api.get('/projects')).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHORIZED',
      });

      expect(onExpired).toHaveBeenCalledTimes(1);
      expect(tokenStore.getAccessToken()).toBeNull();
      expect(tokenStore.getRefreshToken()).toBeNull();
    });

    it('expires the session without a refresh call when there is no refresh token', async () => {
      const onExpired = vi.fn();
      setOnSessionExpired(onExpired);
      const fetchMock = mockFetch(() => errorResponse(401, 'UNAUTHORIZED', 'Missing token'));

      await expect(api.get('/projects')).rejects.toBeInstanceOf(ApiError);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onExpired).toHaveBeenCalledTimes(1);
    });

    it('does not refresh when a login attempt returns 401', async () => {
      tokenStore.set('a', 'refresh-1');
      const fetchMock = mockFetch(() => errorResponse(401, 'INVALID_CREDENTIALS', 'Bad login'));

      await expect(api.post('/auth/login', {}, { auth: false })).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe('buildQuery', () => {
  it('drops undefined, null and empty values', () => {
    expect(buildQuery({ a: 1, b: undefined, c: null, d: '', e: 'x y', f: false })).toBe(
      '?a=1&e=x+y&f=false',
    );
  });

  it('returns an empty string when nothing is left', () => {
    expect(buildQuery({ a: undefined, b: '' })).toBe('');
    expect(buildQuery()).toBe('');
  });
});

describe('tokenStore', () => {
  it('keeps working in memory when localStorage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });

    expect(() => tokenStore.set('access', 'refresh')).not.toThrow();
    expect(tokenStore.getRefreshToken()).toBe('refresh');
    expect(() => tokenStore.clear()).not.toThrow();
    expect(tokenStore.getRefreshToken()).toBeNull();
  });

  it('persists the refresh token but keeps the access token out of storage', () => {
    tokenStore.set('access', 'refresh');

    expect(localStorage.getItem('siteops.refreshToken')).toBe('refresh');
    expect(localStorage).toHaveLength(1);
  });
});
