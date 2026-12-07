import type { ReactElement } from 'react';
import { act } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import type {
  MilestoneDto,
  Page,
  PhaseDto,
  ProjectDto,
  ProjectMemberDto,
  UserDto,
} from '@site/shared';
import { SocketProvider } from '@/features/realtime/SocketProvider';
import { tokenStore } from '@/lib/api';
import { createFakeSocketFactory } from '@/test/fake-socket';
import { installMatchMedia, renderWithProviders } from '@/test/utils';

/** Ids must look like ObjectIds (24 hex characters) because the shared schemas check that. */
export const ids = {
  project: '64b0000000000000000000c1',
  project2: '64b0000000000000000000c2',
  phase1: '64b0000000000000000000d1',
  phase2: '64b0000000000000000000d2',
  milestone1: '64b0000000000000000000e1',
  milestone2: '64b0000000000000000000e2',
  milestone3: '64b0000000000000000000e3',
  user1: '64b000000000000000000001',
  user2: '64b000000000000000000002',
  user3: '64b000000000000000000003',
};

export function makeProject(overrides: Partial<ProjectDto> = {}): ProjectDto {
  return {
    id: ids.project,
    code: 'PRJ-001',
    name: 'Riverside Tower',
    description: 'A 12 storey residential tower.',
    location: { address: '12 River Road', city: 'Pune' },
    budget: 50_000_000,
    startDate: '2026-01-01T00:00:00.000Z',
    expectedEndDate: '2026-12-31T00:00:00.000Z',
    status: 'ACTIVE',
    team: [{ userId: ids.user1, projectRole: 'MANAGER' }],
    version: 3,
    createdAt: '2025-12-01T10:00:00.000Z',
    ...overrides,
  };
}

export function makePage<T>(data: T[], overrides: Partial<Page<T>> = {}): Page<T> {
  return { data, page: 1, limit: 10, total: data.length, totalPages: 1, ...overrides };
}

export function makePhase(overrides: Partial<PhaseDto> = {}): PhaseDto {
  return {
    id: ids.phase1,
    projectId: ids.project,
    name: 'Foundation',
    order: 1,
    startDate: '2026-01-01T00:00:00.000Z',
    endDate: '2026-03-31T00:00:00.000Z',
    ...overrides,
  };
}

export function makeMilestone(overrides: Partial<MilestoneDto> = {}): MilestoneDto {
  return {
    id: ids.milestone1,
    projectId: ids.project,
    phaseId: ids.phase1,
    name: 'Excavation done',
    dueDate: '2099-02-01T00:00:00.000Z',
    status: 'PENDING',
    completedAt: null,
    ...overrides,
  };
}

export function makeMember(overrides: Partial<ProjectMemberDto> = {}): ProjectMemberDto {
  return {
    userId: ids.user1,
    name: 'Asha Rao',
    roleKey: 'PROJECT_MANAGER',
    projectRole: 'MANAGER',
    ...overrides,
  };
}

export function makeUserDto(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: ids.user1,
    name: 'Asha Rao',
    email: 'asha@apex.test',
    roleId: null,
    roleKey: 'PROJECT_MANAGER',
    isActive: true,
    passwordSet: true,
    contractorId: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** The tests' narrow-screen default (no matchMedia match) renders cards; call this for the table. */
export function useDesktopLayout(): void {
  installMatchMedia((query) => query.includes('min-width'));
}

/** Prints the current URL so tests can assert on the query string. */
export function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{`${location.pathname}${location.search}`}</p>;
}

type RenderOptions = NonNullable<Parameters<typeof renderWithProviders>[1]>;

/**
 * Mounts `element` at `path` (for example "/projects/:projectId"). Any other URL renders a stub, so
 * a test can follow navigation and read the new address from the LocationProbe.
 */
export function renderAt(element: ReactElement, path: string, options: RenderOptions) {
  return renderWithProviders(
    <>
      <Routes>
        <Route path={path} element={element} />
        <Route path="*" element={<p>Navigated to another screen</p>} />
      </Routes>
      <LocationProbe />
    </>,
    options,
  );
}

/** Renders with the real SocketProvider over a fake socket, so server events can be simulated. */
export function renderLive(element: ReactElement, path: string, options: RenderOptions) {
  tokenStore.set('access-token', 'refresh-token');
  const sockets = createFakeSocketFactory();
  const view = renderAt(
    <SocketProvider factory={sockets.factory}>{element}</SocketProvider>,
    path,
    options,
  );
  act(() => sockets.latest().simulateConnect());
  return {
    ...view,
    socket: sockets.latest(),
    /** Delivers a server event the way the API relays it. */
    serverEvent(type: string, projectId: string | undefined, payload: unknown = {}) {
      act(() =>
        sockets.latest().serverEmit(type, {
          type,
          organizationId: 'org-1',
          projectId,
          actorId: ids.user2,
          payload,
          occurredAt: new Date().toISOString(),
        }),
      );
    },
  };
}
