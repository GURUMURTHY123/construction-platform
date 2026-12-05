import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import {
  SYSTEM_ROLE_PERMISSIONS,
  type Page,
  type RoleDto,
  type RoleKey,
  type UserDto,
} from '@site/shared';
import { ToastProvider } from '@/components/ui';
import { AuthContext } from '@/features/auth/auth-context';
import { SocketProvider } from '@/features/realtime/SocketProvider';
import { tokenStore } from '@/lib/api';
import { createFakeSocketFactory } from '@/test/fake-socket';
import { createTestQueryClient, errorResponse, jsonResponse, makeAuthValue } from '@/test/utils';
import type { SessionUser } from '@site/shared';

/** Test helpers shared by the users, organizations, audit and notifications tests. */

/** Renders the current URL so a test can assert what a page wrote to the query string. */
export function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

export function pageOf<T>(data: T[], overrides: Partial<Page<T>> = {}): Page<T> {
  return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...overrides };
}

const id = (n: number) => n.toString(16).padStart(24, '0');
export const objectId = id;

export function makeUserDto(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: id(11),
    name: 'Ravi Kumar',
    email: 'ravi@apex-builders.test',
    roleId: id(201),
    roleKey: 'SITE_ENGINEER',
    isActive: true,
    contractorId: null,
    createdAt: '2026-03-02T09:00:00.000Z',
    ...overrides,
  };
}

const ROLE_NAMES: Record<Exclude<RoleKey, 'SUPER_ADMIN'>, string> = {
  ORG_ADMIN: 'Organization Admin',
  PROJECT_MANAGER: 'Project Manager',
  SITE_ENGINEER: 'Site Engineer',
  CONTRACTOR: 'Contractor',
};

/** A system role built from the default matrix, e.g. makeSystemRole('SITE_ENGINEER'). */
export function makeSystemRole(key: Exclude<RoleKey, 'SUPER_ADMIN'>, n: number): RoleDto {
  return {
    id: id(200 + n),
    key,
    name: ROLE_NAMES[key],
    isSystem: true,
    permissions: { ...SYSTEM_ROLE_PERMISSIONS[key] },
  };
}

export function makeCustomRole(overrides: Partial<RoleDto> = {}): RoleDto {
  return {
    id: id(250),
    key: 'CUSTOM_AB12CD34',
    name: 'Safety Officer',
    isSystem: false,
    permissions: { ...SYSTEM_ROLE_PERMISSIONS.CONTRACTOR, audit: 'VIEW' },
    ...overrides,
  };
}

export const DEFAULT_ROLES: RoleDto[] = [
  makeSystemRole('ORG_ADMIN', 1),
  makeSystemRole('PROJECT_MANAGER', 2),
  makeSystemRole('SITE_ENGINEER', 3),
  makeSystemRole('CONTRACTOR', 4),
  makeCustomRole(),
];

/** Parses a fetched URL so route handlers can switch on path, method and query values. */
export function parse(url: string, init: RequestInit) {
  const parsed = new URL(url, 'http://test.local');
  return {
    path: parsed.pathname.replace('/api/v1', ''),
    query: parsed.searchParams,
    method: init.method ?? 'GET',
    body: typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null,
  };
}

export const notFoundResponse = () => errorResponse(404, 'NOT_FOUND', 'No such route in the test');
export { errorResponse, jsonResponse };

/**
 * Like renderWithProviders, but with the real SocketProvider driven by a FakeSocket, so a test
 * can call `socket().serverEmit(...)` and watch the page react to a realtime event.
 */
export function renderWithFakeSocket(
  ui: ReactElement,
  { user, route = '/' }: { user: SessionUser; route?: string },
) {
  tokenStore.set('access-token', 'refresh-token');
  const fake = createFakeSocketFactory();
  const queryClient = createTestQueryClient();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>
          <AuthContext.Provider value={makeAuthValue(user)}>
            <SocketProvider factory={fake.factory}>{ui}</SocketProvider>
          </AuthContext.Provider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient, socket: fake.latest };
}
