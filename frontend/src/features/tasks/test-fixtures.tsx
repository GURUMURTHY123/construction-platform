import { useLocation } from 'react-router-dom';
import type { CommentDto, ProjectMemberDto, TaskDto } from '@site/shared';
import { jsonResponse, mockFetch } from '@/test/utils';

/** Shared builders and a tiny URL router for the tasks tests. Not part of the shipped app. */

export const PROJECT_ID = '64b000000000000000000010';

let sequence = 0;

export function makeTask(overrides: Partial<TaskDto> = {}): TaskDto {
  sequence += 1;
  return {
    id: `task-${sequence}`,
    projectId: PROJECT_ID,
    milestoneId: null,
    title: `Task ${sequence}`,
    description: '',
    status: 'TODO',
    priority: 'MEDIUM',
    position: sequence * 1024,
    dueDate: null,
    assigneeId: null,
    contractorId: null,
    dependsOn: [],
    blockedBy: [],
    clockedInUserIds: [],
    completedAt: null,
    version: 1,
    createdAt: '2026-11-01T09:00:00.000Z',
    updatedAt: '2026-11-02T09:00:00.000Z',
    ...overrides,
  };
}

export function makeMember(overrides: Partial<ProjectMemberDto> = {}): ProjectMemberDto {
  return {
    userId: 'user-1',
    name: 'Asha Rao',
    roleKey: 'PROJECT_MANAGER',
    projectRole: 'MANAGER',
    ...overrides,
  };
}

export function makeComment(overrides: Partial<CommentDto> = {}): CommentDto {
  sequence += 1;
  return {
    id: `comment-${sequence}`,
    taskId: 'task-1',
    projectId: PROJECT_ID,
    authorId: 'user-2',
    authorName: 'Ravi Kumar',
    body: 'Concrete arrives at 9.',
    createdAt: '2026-11-03T09:00:00.000Z',
    ...overrides,
  };
}

export function pageOf<T>(data: T[], page = 1, totalPages = 1) {
  return { data, page, limit: 100, total: data.length, totalPages };
}

export interface ApiRequest {
  url: URL;
  method: string;
  /** Parsed JSON body (undefined when none was sent). */
  body: Record<string, unknown> | undefined;
  headers: Record<string, string>;
  /** Values captured from `:name` segments of the route pattern. */
  params: Record<string, string>;
}

export type RouteHandler = (request: ApiRequest) => Response | Promise<Response>;

/**
 * Routes mocked fetch calls by "METHOD /path". `:id` style segments match any value, e.g.
 * { 'POST /tasks/:id/move': (req) => jsonResponse(...) }. Unmatched requests fail the test loudly.
 */
export function mockApi(routes: Record<string, RouteHandler>) {
  const compiled = Object.entries(routes).map(([key, handler]) => {
    const [method = 'GET', pattern = ''] = key.split(' ');
    const names: string[] = [];
    const source = pattern.replace(/:([A-Za-z]+)/g, (_match, name: string) => {
      names.push(name);
      return '([^/]+)';
    });
    return { method, regex: new RegExp(`^${source}$`), names, handler };
  });

  return mockFetch((rawUrl, init) => {
    const url = new URL(rawUrl, 'http://localhost');
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = init.method ?? 'GET';
    for (const route of compiled) {
      const match = route.regex.exec(path);
      if (route.method !== method || !match) continue;
      const params = Object.fromEntries(
        route.names.map((name, index) => [name, match[index + 1]!]),
      );
      const headers = (init.headers ?? {}) as Record<string, string>;
      const body = init.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      return route.handler({ url, method, body, headers, params });
    }
    return jsonResponse({ error: { code: 'NOT_MOCKED', message: `${method} ${path}` } }, 500);
  });
}

/** Requests the mock received for one "METHOD /path" (exact path, query ignored). */
export function callsTo(mock: ReturnType<typeof mockFetch>, method: string, path: string) {
  return mock.mock.calls.filter(([input, init]) => {
    const url = new URL(String(input), 'http://localhost');
    return (init?.method ?? 'GET') === method && url.pathname === `/api/v1${path}`;
  });
}

/** Renders the current URL so tests can assert on query-string state. */
export function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}
