import { act } from '@testing-library/react';
import type {
  MaterialDto,
  MaterialRequestDto,
  Page,
  ProjectDto,
  SessionUser,
  StockMovementDto,
} from '@site/shared';
import { tokenStore } from '@/lib/api';
import { SocketProvider } from '@/features/realtime/SocketProvider';
import { createFakeSocketFactory } from '@/test/fake-socket';
import { errorResponse, jsonResponse, mockFetch, renderWithProviders } from '@/test/utils';
import type { ReactElement } from 'react';

// Shared fixtures and helpers for the inventory and approvals tests.

export const IDS = {
  project: '64b0000000000000000000c1',
  project2: '64b0000000000000000000c2',
  cement: '64b0000000000000000000d1',
  steel: '64b0000000000000000000d2',
  request: '64b0000000000000000000e1',
  approval: '64b0000000000000000000f1',
  otherUser: '64b0000000000000000000aa',
} as const;

export function makeMaterial(overrides: Partial<MaterialDto> = {}): MaterialDto {
  return {
    id: IDS.cement,
    sku: 'CEM-OPC-50',
    name: 'Portland cement 50 kg',
    unit: 'BAG',
    unitCost: 420,
    onHand: 100,
    reserved: 30,
    available: 70,
    reorderLevel: 20,
    lowStock: false,
    supplier: 'UltraBuild Supplies',
    version: 3,
    createdAt: '2026-11-01T08:00:00.000Z',
    ...overrides,
  };
}

export function makeRequest(overrides: Partial<MaterialRequestDto> = {}): MaterialRequestDto {
  return {
    id: IDS.request,
    projectId: IDS.project,
    materialId: IDS.cement,
    materialName: 'Portland cement 50 kg',
    materialSku: 'CEM-OPC-50',
    quantity: 25,
    note: '',
    status: 'PENDING',
    requestedBy: IDS.otherUser,
    requestedByName: 'Ravi Kumar',
    approvalId: IDS.approval,
    createdAt: '2026-12-01T09:00:00.000Z',
    decidedAt: null,
    issuedAt: null,
    ...overrides,
  };
}

export function makeProject(overrides: Partial<ProjectDto> = {}): ProjectDto {
  return {
    id: IDS.project,
    code: 'PRJ-001',
    name: 'Riverside Towers',
    description: '',
    location: { address: '1 River Rd', city: 'Pune' },
    startDate: '2026-01-01T00:00:00.000Z',
    expectedEndDate: '2027-01-01T00:00:00.000Z',
    status: 'ACTIVE',
    team: [],
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function makeMovement(overrides: Partial<StockMovementDto> = {}): StockMovementDto {
  return {
    id: '64b0000000000000000000b1',
    materialId: IDS.cement,
    type: 'RECEIPT',
    quantity: 50,
    onHandAfter: 150,
    reservedAfter: 30,
    projectId: null,
    requestId: null,
    actorId: null,
    reason: 'Delivery DN-77',
    createdAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

export function pageOf<T>(data: T[], overrides: Partial<Page<T>> = {}): Page<T> {
  return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...overrides };
}

// ---- fetch routing

export interface RecordedCall {
  method: string;
  url: URL;
  body: unknown;
  headers: Record<string, string>;
}

type Responder = Response | unknown | ((call: RecordedCall) => Response | unknown);

/**
 * Routes mocked requests by "METHOD /api/v1/path". A responder may be a Response, a function of the
 * recorded call, or a plain object (sent as a 200 JSON body). Unknown routes answer 404, so a test
 * fails loudly instead of hanging when the app calls something unexpected.
 */
export function routeFetch(routes: Record<string, Responder>) {
  const calls: RecordedCall[] = [];
  const mock = mockFetch((rawUrl, init) => {
    const url = new URL(rawUrl, 'http://localhost');
    const method = (init.method ?? 'GET').toUpperCase();
    const call: RecordedCall = {
      method,
      url,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const responder = routes[`${method} ${url.pathname}`];
    if (responder === undefined)
      return errorResponse(404, 'NOT_FOUND', `No mock for ${method} ${url.pathname}`);
    const result =
      typeof responder === 'function'
        ? (responder as (c: RecordedCall) => unknown)(call)
        : responder;
    // A responder may be async (to simulate a slow server), so wait for it before building the response.
    const toResponse = (value: unknown) =>
      value instanceof Response ? value : jsonResponse(value);
    return result instanceof Promise ? result.then(toResponse) : toResponse(result);
  });
  return {
    mock,
    calls,
    /** Recorded calls to one route, in order. */
    to: (route: string) => calls.filter((call) => `${call.method} ${call.url.pathname}` === route),
  };
}

// ---- rendering with a working realtime client

/**
 * Renders inside the real SocketProvider backed by a FakeSocket, so tests can push server events
 * with `socket.serverEmit(...)` and watch the screen react.
 */
export function renderWithRealtime(
  ui: ReactElement,
  options: { user: SessionUser; route?: string },
) {
  tokenStore.set('test-access', 'test-refresh');
  const fake = createFakeSocketFactory();
  const result = renderWithProviders(
    <SocketProvider factory={fake.factory}>{ui}</SocketProvider>,
    options,
  );
  act(() => fake.latest().simulateConnect());
  return { ...result, socket: fake.latest() };
}

/** The envelope the server sends for a domain event. */
export function serverEvent(type: string, payload: unknown = {}) {
  return {
    type,
    organizationId: 'org',
    projectId: null,
    actorId: null,
    payload,
    occurredAt: new Date().toISOString(),
  };
}
