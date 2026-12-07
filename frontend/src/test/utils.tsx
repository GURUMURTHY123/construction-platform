import { type ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { type Page, type RoleKey, type SessionUser, SYSTEM_ROLE_PERMISSIONS } from '@site/shared';
import { ToastProvider } from '@/components/ui';
import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context';
import { SocketContext, type SocketContextValue } from '@/features/realtime/SocketProvider';
import { can as hasPermission } from '@/lib/permissions';

// ---- fetch mocking

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function errorResponse(status: number, code: string, message: string, details?: unknown) {
  return jsonResponse({ error: { code, message, details } }, status);
}

export type FetchHandler = (url: string, init: RequestInit) => Response | Promise<Response>;

/** Replaces global fetch with a mock. Returns the mock so tests can inspect calls. */
export function mockFetch(handler: FetchHandler) {
  const mock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) =>
    Promise.resolve(handler(String(input), init)),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

/** Header value from the Nth fetch call (headers are plain objects in our client). */
export function headerOf(init: RequestInit | undefined, name: string): string | undefined {
  return (init?.headers as Record<string, string> | undefined)?.[name];
}

// ---- matchMedia mocking

type MediaListener = () => void;

/**
 * Installs a controllable window.matchMedia. `matches` decides the result per query, and the
 * returned `trigger()` re-evaluates and notifies listeners (to simulate a system theme change).
 */
export function installMatchMedia(matches: (query: string) => boolean) {
  const listeners = new Set<MediaListener>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return matches(query);
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: MediaListener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: MediaListener) => listeners.delete(listener),
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return { trigger: () => listeners.forEach((listener) => listener()) };
}

// ---- users and context values

export function makeUser(
  roleKey: RoleKey = 'PROJECT_MANAGER',
  overrides: Partial<SessionUser> = {},
): SessionUser {
  return {
    id: '64b000000000000000000001',
    name: 'Asha Rao',
    email: 'pm@apex-builders.test',
    organizationId: roleKey === 'SUPER_ADMIN' ? null : '64b0000000000000000000a1',
    roleKey,
    permissions: { ...SYSTEM_ROLE_PERMISSIONS[roleKey] },
    contractorId: null,
    ...overrides,
  };
}

/** A static auth value (no network) for components that only read the session. */
export function makeAuthValue(user: SessionUser | null): AuthContextValue {
  return {
    user,
    status: user ? 'authenticated' : 'anonymous',
    login: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    can: (module, level) => hasPermission(user?.permissions, module, level),
  };
}

export function makeSocketValue(overrides: Partial<SocketContextValue> = {}): SocketContextValue {
  return {
    connectionState: 'connected',
    joinProject: vi.fn().mockResolvedValue({ ok: true }),
    leaveProject: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
    reconnectWithLatestToken: vi.fn(),
    ...overrides,
  };
}

export function createTestQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
}

interface RenderOptions {
  /** Initial URL for the memory router. */
  route?: string;
  /** Signed-in user for the static auth context. null renders as anonymous. */
  user?: SessionUser | null;
  queryClient?: QueryClient;
  socket?: SocketContextValue;
}

/**
 * Renders with query client, toasts, router and static auth + socket contexts.
 * For tests of the real AuthProvider or SocketProvider, render those explicitly instead.
 */
export function renderWithProviders(
  ui: ReactElement,
  { route = '/', user = null, queryClient, socket }: RenderOptions = {},
): RenderResult & { queryClient: QueryClient } {
  const client = queryClient ?? createTestQueryClient();
  const result = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>
          <AuthContext.Provider value={makeAuthValue(user)}>
            <SocketContext.Provider value={socket ?? makeSocketValue()}>
              {ui}
            </SocketContext.Provider>
          </AuthContext.Provider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return Object.assign(result, { queryClient: client });
}

/** A one-page API list response around `data`. */
export function pageOf<T>(data: T[], overrides: Partial<Page<T>> = {}): Page<T> {
  return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...overrides };
}

/** A valid 24-character id from a small number, because the shared schemas require ObjectIds. */
export const objectId = (n: number): string => n.toString(16).padStart(24, '0');
