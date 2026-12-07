import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { TaskDto } from '@site/shared';
import { qk } from '@/lib/query-keys';
import { mergeTask, removeTask } from './board-logic';

/**
 * Helpers that read and write the cached task lists. Every list is stored as a plain TaskDto[]
 * under ['tasks', 'list', filters]. The filters object tells us what kind of list it is:
 *   { projectId, q }   a project's tasks (q = server-side search, '' for the full board)
 *   { scope: 'mine' }  the "My tasks" page
 *   { scope: 'all-projects', q }  the Tasks page board across every project the user can see
 */
export interface TaskListFilters {
  projectId?: string;
  q?: string;
  scope?: string;
}

const LIST_PREFIX = [...qk.tasks.all, 'list'] as const;

/** The filters key of the Tasks page board that spans every visible project. */
export const ALL_PROJECTS_SCOPE = 'all-projects';

export function filtersOf(key: QueryKey): TaskListFilters {
  const filters = key[2];
  return typeof filters === 'object' && filters !== null ? (filters as TaskListFilters) : {};
}

function eachList(
  queryClient: QueryClient,
  visit: (key: QueryKey, tasks: TaskDto[], filters: TaskListFilters) => void,
): void {
  for (const [key, tasks] of queryClient.getQueriesData<TaskDto[]>({ queryKey: LIST_PREFIX })) {
    if (tasks) visit(key, tasks, filtersOf(key));
  }
}

// ---- optimistic updates

export type ListSnapshot = Array<[QueryKey, TaskDto[]]>;

/** A copy of every cached list of a project, taken before an optimistic change. */
export function snapshotProjectLists(queryClient: QueryClient, projectId: string): ListSnapshot {
  const snapshot: ListSnapshot = [];
  eachList(queryClient, (key, tasks, filters) => {
    if (filters.projectId === projectId) snapshot.push([key, tasks]);
  });
  return snapshot;
}

/** Puts the lists back exactly as they were (used when the server rejects the change). */
export function restoreSnapshot(queryClient: QueryClient, snapshot: ListSnapshot): void {
  for (const [key, tasks] of snapshot) queryClient.setQueryData(key, tasks);
}

/** Applies `update` to every cached list of a project (the full board and any search result). */
export function updateProjectLists(
  queryClient: QueryClient,
  projectId: string,
  update: (tasks: TaskDto[]) => TaskDto[],
): void {
  eachList(queryClient, (key, tasks, filters) => {
    if (filters.projectId === projectId) queryClient.setQueryData(key, update(tasks));
  });
}

// ---- merging what the server tells us

/**
 * Applies a task from the server (response or realtime event) to every cache that may show it:
 * all lists that already contain it, the unfiltered project board (which also gets new tasks),
 * and the single-task cache the drawer reads.
 */
export function mergeServerTask(queryClient: QueryClient, task: TaskDto): void {
  eachList(queryClient, (key, tasks, filters) => {
    // Unfiltered boards also receive new tasks; filtered lists only update tasks they already show.
    const isFullBoard =
      (filters.projectId === task.projectId && !filters.q && filters.scope === undefined) ||
      (filters.scope === ALL_PROJECTS_SCOPE && !filters.q);
    const next = mergeTask(tasks, task, { insert: isFullBoard });
    if (next !== tasks) queryClient.setQueryData(key, next);
  });

  const detailKey = qk.tasks.detail(task.id);
  if (queryClient.getQueryData(detailKey) !== undefined) {
    // Never replace a newer copy with an older one.
    queryClient.setQueryData<TaskDto>(detailKey, (old) =>
      old && old.version > task.version ? old : task,
    );
  }

  // "My tasks" groups by status and filters by assignee, so a change can move a row between
  // groups or out of the list. Let the server decide instead of guessing.
  void queryClient.invalidateQueries({
    queryKey: LIST_PREFIX,
    predicate: (query) => filtersOf(query.queryKey).scope === 'mine',
  });
}

export function removeTaskFromCaches(queryClient: QueryClient, id: string): void {
  eachList(queryClient, (key, tasks) => {
    const next = removeTask(tasks, id);
    if (next !== tasks) queryClient.setQueryData(key, next);
  });
}

/** Marks a project's lists stale so the active ones refetch. */
export function invalidateProjectLists(queryClient: QueryClient, projectId: string): void {
  void queryClient.invalidateQueries({
    queryKey: LIST_PREFIX,
    predicate: (query) => filtersOf(query.queryKey).projectId === projectId,
  });
}

/** Finds a task in any cached list. Lets the drawer open instantly from a card or row. */
export function findCachedTask(queryClient: QueryClient, id: string): TaskDto | undefined {
  let found: TaskDto | undefined;
  eachList(queryClient, (_key, tasks) => {
    found ??= tasks.find((task) => task.id === id);
  });
  return found;
}
