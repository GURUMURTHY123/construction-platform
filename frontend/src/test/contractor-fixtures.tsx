import { act } from '@testing-library/react';
import type {
  AssignmentDto,
  ContractorDto,
  EventType,
  InvoiceDto,
  Page,
  ProgressDto,
  ProjectDto,
} from '@site/shared';
import { RealtimeClient, type DomainEvent } from '@/lib/socket';
import { createFakeSocketFactory } from '@/test/fake-socket';
import {
  errorResponse,
  jsonResponse,
  makeSocketValue,
  mockFetch,
  objectId,
  pageOf,
} from '@/test/utils';

// Fixtures and helpers for the contractors, invoices and budget tests.

/** A valid 24-character id from a small number, because the shared schemas require ObjectIds. */
export const oid = objectId;

/** A one-page list response; these screens show 10 rows per page. */
export function page<T>(data: T[], overrides: Partial<Page<T>> = {}): Page<T> {
  return pageOf(data, { limit: 10, ...overrides });
}

export function makeContractor(overrides: Partial<ContractorDto> = {}): ContractorDto {
  return {
    id: oid(101),
    name: 'Ravi Kumar',
    company: 'Kumar Electricals',
    trade: 'Electrical',
    email: 'ravi@kumar.test',
    phone: '+91 98765 43210',
    status: 'ACTIVE',
    hasLogin: true,
    version: 3,
    createdAt: '2026-01-10T09:00:00.000Z',
    ...overrides,
  };
}

export function makeProject(overrides: Partial<ProjectDto> = {}): ProjectDto {
  return {
    id: oid(201),
    code: 'APX-001',
    name: 'Riverside Tower',
    description: '',
    location: { address: '1 River Rd', city: 'Pune' },
    startDate: '2026-01-01T00:00:00.000Z',
    expectedEndDate: '2026-12-31T00:00:00.000Z',
    status: 'ACTIVE',
    team: [],
    version: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function makeAssignment(overrides: Partial<AssignmentDto> = {}): AssignmentDto {
  return {
    id: oid(301),
    contractorId: oid(101),
    contractorName: 'Ravi Kumar',
    projectId: oid(201),
    scope: 'Wiring for floors 1 to 4',
    agreedCost: 100000,
    invoicedAmount: 40000,
    remainingCost: 60000,
    status: 'ACTIVE',
    percentComplete: 35,
    startDate: null,
    endDate: null,
    createdAt: '2026-02-01T09:00:00.000Z',
    ...overrides,
  };
}

export function makeProgress(overrides: Partial<ProgressDto> = {}): ProgressDto {
  return {
    id: oid(401),
    assignmentId: oid(301),
    contractorId: oid(101),
    projectId: oid(201),
    percentComplete: 35,
    notes: 'Conduits laid on floors 1 and 2',
    createdAt: '2026-03-01T09:00:00.000Z',
    ...overrides,
  };
}

export function makeInvoice(overrides: Partial<InvoiceDto> = {}): InvoiceDto {
  return {
    id: oid(501),
    number: 'INV-0001',
    projectId: oid(201),
    contractorId: oid(101),
    contractorName: 'Ravi Kumar',
    assignmentId: oid(301),
    taskId: null,
    taskTitle: null,
    amount: 25000,
    description: 'Stage 1 wiring',
    status: 'DRAFT',
    approvalId: null,
    rejectionReason: '',
    submittedAt: null,
    paidAt: null,
    version: 2,
    createdAt: '2026-03-05T09:00:00.000Z',
    ...overrides,
  };
}

// ---- fetch routing

export interface RecordedCall {
  method: string;
  url: URL;
  body: unknown;
}

type Handler = (call: RecordedCall) => Response;

/**
 * Routes mocked requests by "METHOD /api/v1/path". Handlers are looked up on every request, so a
 * test can swap one mid-way (for example to make a retry succeed). Unmatched requests answer 404.
 */
export function mockApi(routes: Record<string, Handler>) {
  const calls: RecordedCall[] = [];
  const fetchMock = mockFetch((raw, init) => {
    const url = new URL(raw, 'http://localhost');
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const call = { method, url, body };
    calls.push(call);
    const handler = routes[`${method} ${url.pathname}`];
    return handler
      ? handler(call)
      : errorResponse(404, 'NOT_FOUND', `No mock for ${method} ${url.pathname}`);
  });
  return {
    routes,
    fetchMock,
    calls,
    /** Requests made so far to one endpoint, oldest first. */
    to: (method: string, path: string) =>
      calls.filter((call) => call.method === method && call.url.pathname === path),
  };
}

export const ok = (body: unknown) => () => jsonResponse(body);

// ---- realtime

/**
 * A socket context backed by the real RealtimeClient and a FakeSocket, so `emit` travels the same
 * path a server event would: socket -> client dispatcher -> useSocketEvent subscribers.
 */
export function createRealtimeHarness() {
  const fake = createFakeSocketFactory();
  const client = new RealtimeClient({ factory: fake.factory, getToken: () => 'test-token' });
  client.connect();
  fake.latest().simulateConnect();
  const socket = makeSocketValue({
    subscribe: client.subscribe.bind(client) as ReturnType<typeof makeSocketValue>['subscribe'],
  });
  return {
    socket,
    emit: (type: EventType, payload: unknown = {}) => {
      const event: DomainEvent = {
        type,
        organizationId: oid(1),
        actorId: oid(2),
        payload,
        occurredAt: '2026-03-01T09:00:00.000Z',
      };
      act(() => fake.latest().serverEmit(type, event));
    },
  };
}
