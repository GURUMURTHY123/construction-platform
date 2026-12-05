import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommentDto, ProjectMemberDto, TaskDto } from '@site/shared';
import { useToast } from '@/components/ui';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import type { DomainEvent } from '@/lib/socket';
import { ApiError } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { applyOptimisticMove, type MovePlan } from './board-logic';
import { isOwnMutation } from './mutation-ids';
import {
  findCachedTask,
  filtersOf,
  invalidateProjectLists,
  mergeServerTask,
  removeTaskFromCaches,
  restoreSnapshot,
  snapshotProjectLists,
  updateProjectLists,
  type ListSnapshot,
} from './task-cache';
import { describeTaskError, isVersionConflict, readCurrentTask } from './task-errors';
import { fetchMembers, fetchProjectTasks, fetchTask, moveTaskRequest } from './tasks-api';

/**
 * Every task of a project, in board order (position ascending), across all pages.
 *
 * - `projectId`: the project to load.
 * - `search`: optional text sent to the server as `?q=`. Leave it out for the whole board.
 *
 * Returns the TanStack Query result with `data: TaskDto[]`. The list stays up to date through the
 * board's realtime handlers, so other screens can read it without extra requests.
 */
export function useProjectTasks(projectId: string, search = '') {
  return useQuery({
    queryKey: qk.tasks.list({ projectId, q: search }),
    queryFn: ({ signal }) => fetchProjectTasks(projectId, search, signal),
    enabled: Boolean(projectId),
    // While a new search is loading keep showing the previous result of this project, so the
    // board does not blink back to skeletons on every keystroke.
    placeholderData: (previous, previousQuery) =>
      previousQuery && filtersOf(previousQuery.queryKey).projectId === projectId
        ? previous
        : undefined,
  });
}

/** People who can be assigned in a project. Failing to load them is not fatal: names just fall back. */
export function useProjectMembers(projectId: string | undefined) {
  return useQuery({
    queryKey: [...qk.projects.detail(projectId ?? ''), 'members'] as const,
    queryFn: ({ signal }) => fetchMembers(projectId ?? '', signal),
    enabled: Boolean(projectId),
    staleTime: 60_000,
  });
}

export function memberName(
  members: readonly ProjectMemberDto[] | undefined,
  userId: string | null,
): string | undefined {
  if (!userId) return undefined;
  return members?.find((member) => member.userId === userId)?.name;
}

/**
 * One task, for the drawer. It opens instantly from the copy the board or list already has, and
 * the request makes sure the version we edit from is current.
 */
export function useTask(taskId: string | null) {
  const queryClient = useQueryClient();
  return useQuery<TaskDto>({
    queryKey: qk.tasks.detail(taskId ?? ''),
    queryFn: ({ signal }) => fetchTask(taskId ?? '', signal),
    enabled: Boolean(taskId),
    placeholderData: () => (taskId ? findCachedTask(queryClient, taskId) : undefined),
  });
}

/** Returns `value` once it has stopped changing for `delayMs` (used for the search box). */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

// ---- moving a card

interface MoveContext {
  snapshot: ListSnapshot;
}

/**
 * Moves a card with an optimistic update:
 *  1. onMutate snapshots the cached lists and moves the card straight away.
 *  2. onSuccess swaps in the server's copy (new version and the real position).
 *  3. onError restores the snapshot and explains what happened.
 * `movingIds` lists cards with a request in flight, so they cannot be dragged again with a stale version.
 */
export function useMoveTask(projectId: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [movingIds, setMovingIds] = useState<ReadonlySet<string>>(new Set());

  const setMoving = (id: string, moving: boolean) =>
    setMovingIds((current) => {
      const next = new Set(current);
      if (moving) next.add(id);
      else next.delete(id);
      return next;
    });

  const mutation = useMutation<TaskDto, unknown, MovePlan, MoveContext>({
    mutationFn: moveTaskRequest,
    onMutate: async (plan) => {
      // A refetch that lands after our optimistic change would overwrite it with stale data.
      await queryClient.cancelQueries({ queryKey: qk.tasks.all });
      const snapshot = snapshotProjectLists(queryClient, projectId);
      updateProjectLists(queryClient, projectId, (tasks) => applyOptimisticMove(tasks, plan));
      setMoving(plan.taskId, true);
      return { snapshot };
    },
    onSuccess: (task) => mergeServerTask(queryClient, task),
    onError: (error, _plan, context) => {
      if (context) restoreSnapshot(queryClient, context.snapshot);
      const message = describeTaskError(error, 'move');
      toast.error(message.title, message.description);

      if (isVersionConflict(error)) {
        // The server told us what the card looks like now: show it, then refetch the rest.
        const current = readCurrentTask(error);
        if (current) mergeServerTask(queryClient, current);
        invalidateProjectLists(queryClient, projectId);
      } else if (error instanceof ApiError && error.code === 'INVALID_NEIGHBOR') {
        invalidateProjectLists(queryClient, projectId);
      }
    },
    onSettled: (_task, _error, plan) => setMoving(plan.taskId, false),
  });

  return { move: mutation.mutate, movingIds };
}

// ---- realtime

interface TaskEventPayload {
  task?: TaskDto;
  clientMutationId?: string;
  /** Sent when the server renumbered a column: positions changed everywhere in it. */
  reorder?: { projectId: string; status: string };
}

interface CommentEventPayload {
  comment?: CommentDto;
  clientMutationId?: string;
}

interface TaskDeletedPayload {
  id: string;
  clientMutationId?: string;
}

/**
 * Keeps the cached task lists in step with what other people do. Events caused by this browser
 * (same X-Client-Mutation-Id) are skipped so our own change does not flash.
 *
 * - `projectId`: only react to events of this project; omit to react to every joined project.
 * - `onRemoteChange`: called with the task id and the actor's user id after a change by someone else.
 * Joining the project room is the caller's job (useProjectRoom).
 */
export function useTaskRealtime(
  projectId: string | undefined,
  onRemoteChange?: (taskId: string, actorId: string) => void,
): void {
  const queryClient = useQueryClient();

  const handleTaskEvent = (event: DomainEvent<TaskEventPayload>) => {
    const { payload } = event;
    const eventProjectId = event.projectId ?? payload.task?.projectId ?? payload.reorder?.projectId;
    if (projectId && eventProjectId !== projectId) return;
    if (isOwnMutation(payload.clientMutationId)) return;

    if (payload.reorder) {
      // Positions changed for a whole column; cheaper to refetch than to guess them.
      if (eventProjectId) invalidateProjectLists(queryClient, eventProjectId);
      return;
    }
    if (payload.task) {
      mergeServerTask(queryClient, payload.task);
      onRemoteChange?.(payload.task.id, event.actorId);
    }
  };

  useSocketEvent<TaskEventPayload>('task.created', handleTaskEvent);
  useSocketEvent<TaskEventPayload>('task.updated', handleTaskEvent);
  useSocketEvent<TaskEventPayload>('task.moved', handleTaskEvent);

  useSocketEvent<TaskDeletedPayload>('task.deleted', (event) => {
    if (projectId && event.projectId !== projectId) return;
    if (isOwnMutation(event.payload.clientMutationId)) return;
    removeTaskFromCaches(queryClient, event.payload.id);
  });

  // A comment from someone else is appended to that task's comment list, if the drawer has loaded
  // one; otherwise the list will include it when it is first fetched.
  useSocketEvent<CommentEventPayload>('comment.created', (event) => {
    const { comment, clientMutationId } = event.payload;
    if (projectId && event.projectId !== projectId) return;
    if (!comment || isOwnMutation(clientMutationId)) return;
    queryClient.setQueryData<CommentDto[]>(commentsKey(comment.taskId), (existing) =>
      existing ? appendComment(existing, comment) : existing,
    );
    onRemoteChange?.(comment.taskId, event.actorId);
  });
}

// ---- comments cache helpers (shared by the drawer's comment list and its realtime handler)

export function commentsKey(taskId: string) {
  return [...qk.tasks.detail(taskId), 'comments'] as const;
}

/** Appends a comment unless a comment with the same id is already there. */
export function appendComment(
  comments: readonly CommentDto[] | undefined,
  comment: CommentDto,
): CommentDto[] {
  const list = comments ?? [];
  return list.some((existing) => existing.id === comment.id) ? [...list] : [...list, comment];
}
