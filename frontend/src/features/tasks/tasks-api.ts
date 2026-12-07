import type {
  CommentDto,
  Page,
  ProjectDto,
  ProjectMemberDto,
  TaskDto,
  TaskPriority,
  TaskStatus,
} from '@site/shared';
import { api, type QueryParams } from '@/lib/api';
import { toMoveBody, type MovePlan } from './board-logic';
import { mutationOptions } from './mutation-ids';

/** The API caps a page at 100 rows, so anything bigger is fetched page by page. */
const PAGE_SIZE = 100;

export async function fetchAllPages<T>(
  path: string,
  query: QueryParams,
  signal?: AbortSignal,
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  for (;;) {
    const result = await api.get<Page<T>>(path, {
      query: { ...query, limit: PAGE_SIZE, page },
      signal,
    });
    items.push(...result.data);
    if (result.page >= result.totalPages || result.data.length === 0) return items;
    page = result.page + 1;
  }
}

// ---- reads

/** Every task of a project in board order, optionally narrowed by the server-side text search. */
export function fetchProjectTasks(projectId: string, q: string, signal?: AbortSignal) {
  return fetchAllPages<TaskDto>('/tasks', { projectId, sort: 'position:asc', q }, signal);
}

export function fetchTask(id: string, signal?: AbortSignal) {
  return api.get<TaskDto>(`/tasks/${id}`, { signal });
}

export function fetchMembers(projectId: string, signal?: AbortSignal) {
  return api.get<ProjectMemberDto[]>(`/projects/${projectId}/members`, { signal });
}

export function fetchComments(taskId: string, signal?: AbortSignal) {
  return fetchAllPages<CommentDto>(`/tasks/${taskId}/comments`, { sort: 'createdAt:asc' }, signal);
}

/** Id -> name lookup for the "My tasks" page. */
export async function fetchProjectLookup(signal?: AbortSignal): Promise<ProjectDto[]> {
  return fetchAllPages<ProjectDto>('/projects', {}, signal);
}

export interface MyTasksFilters {
  /** Contractors are already limited to their own tasks by the API, so they do not send `mine`. */
  mine: boolean;
  status: TaskStatus | '';
  overdue: boolean;
}

export function fetchMyTasks(filters: MyTasksFilters, signal?: AbortSignal) {
  return fetchAllPages<TaskDto>(
    '/tasks',
    {
      mine: filters.mine ? 'true' : undefined,
      status: filters.status,
      overdue: filters.overdue ? 'true' : undefined,
    },
    signal,
  );
}

// ---- writes (each carries a fresh X-Client-Mutation-Id so our own realtime echo can be ignored)

export function moveTaskRequest(plan: MovePlan) {
  return api.post<TaskDto>(`/tasks/${plan.taskId}/move`, toMoveBody(plan), mutationOptions());
}

export function createTaskRequest(projectId: string, title: string) {
  return api.post<TaskDto>('/tasks', { projectId, title }, mutationOptions());
}

/** The full "New task" form. Optional fields left empty are not sent, so the API applies its defaults. */
export interface NewTaskInput {
  projectId: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  assigneeId?: string;
  contractorId?: string;
  dueDate?: string;
}

export function createFullTaskRequest(input: NewTaskInput) {
  return api.post<TaskDto>('/tasks', input, mutationOptions());
}

/** Only the fields that changed are sent: the API rejects unknown fields. */
export interface TaskPatch {
  title?: string;
  description?: string;
  priority?: TaskPriority;
  /** ISO date-time, or null to clear. */
  dueDate?: string | null;
  assigneeId?: string | null;
  contractorId?: string | null;
}

export function updateTaskRequest(id: string, version: number, patch: TaskPatch) {
  return api.patch<TaskDto>(`/tasks/${id}`, { version, ...patch }, mutationOptions());
}

export function setDependenciesRequest(id: string, version: number, dependsOn: string[]) {
  return api.put<TaskDto>(`/tasks/${id}/dependencies`, { version, dependsOn }, mutationOptions());
}

export function deleteTaskRequest(id: string) {
  return api.delete<void>(`/tasks/${id}`, mutationOptions());
}

export function addCommentRequest(taskId: string, body: string) {
  return api.post<CommentDto>(`/tasks/${taskId}/comments`, { body }, mutationOptions());
}
