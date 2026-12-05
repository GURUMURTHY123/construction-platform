import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type MoveTaskInput,
  type TaskDto,
  type TaskPriority,
  type TaskStatus,
} from '@site/shared';
import { POSITION_STEP } from './constants';

/**
 * Pure board logic: no React, no network. Everything the drag and drop handlers and the realtime
 * handlers need to compute lives here so it can be tested without simulating a drag.
 */

export type TasksByStatus = Record<TaskStatus, TaskDto[]>;

export function isTaskStatus(value: string): value is TaskStatus {
  return (TASK_STATUSES as readonly string[]).includes(value);
}

export function isTaskPriority(value: string): value is TaskPriority {
  return (TASK_PRIORITIES as readonly string[]).includes(value);
}

/** Lowest position first. Equal positions fall back to id so the order never flickers. */
export function sortByPosition(tasks: readonly TaskDto[]): TaskDto[] {
  return [...tasks].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

export function groupByStatus(tasks: readonly TaskDto[]): TasksByStatus {
  const groups: TasksByStatus = { TODO: [], IN_PROGRESS: [], REVIEW: [], DONE: [] };
  for (const task of sortByPosition(tasks)) groups[task.status].push(task);
  return groups;
}

// ---- filters that run in the browser (search is sent to the server instead)

export interface ClientFilters {
  /** '' = everyone, 'unassigned' = nobody, otherwise a user id. */
  assignee: string;
  priority: TaskPriority | '';
  mine: boolean;
}

export function filterTasks(
  tasks: readonly TaskDto[],
  filters: ClientFilters,
  userId: string | null,
): TaskDto[] {
  return tasks.filter((task) => {
    if (filters.mine && task.assigneeId !== userId) return false;
    if (filters.priority && task.priority !== filters.priority) return false;
    if (filters.assignee === 'unassigned') return task.assigneeId === null;
    if (filters.assignee && task.assigneeId !== filters.assignee) return false;
    return true;
  });
}

// ---- dependencies

/**
 * Recomputes each task's `blockedBy` from the statuses we have locally, so the lock icons react
 * the moment a prerequisite is dragged into or out of Done. A prerequisite missing from the list
 * (for example hidden by a search) keeps whatever the server said.
 */
export function withBlockedBy(tasks: readonly TaskDto[]): TaskDto[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return tasks.map((task) => {
    const blockedBy = task.dependsOn.filter((id) => {
      const prerequisite = byId.get(id);
      return prerequisite ? prerequisite.status !== 'DONE' : task.blockedBy.includes(id);
    });
    const unchanged =
      blockedBy.length === task.blockedBy.length &&
      blockedBy.every((id, index) => id === task.blockedBy[index]);
    return unchanged ? task : { ...task, blockedBy };
  });
}

/** The unfinished prerequisites of a task, as full tasks where we know them. */
export function blockersOf(
  tasks: readonly TaskDto[],
  task: TaskDto,
): Array<{ id: string; title: string }> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return task.blockedBy.map((id) => ({ id, title: byId.get(id)?.title ?? 'Another task' }));
}

// ---- drag and drop

/** Everything needed to show a move immediately and to ask the server for it. */
export interface MovePlan {
  taskId: string;
  version: number;
  fromStatus: TaskStatus;
  status: TaskStatus;
  /** Card directly above the drop position in the target column. */
  prevId?: string;
  /** Card directly below the drop position in the target column. */
  nextId?: string;
  /** Provisional position shown until the server answers with the real one. */
  position: number;
}

function provisionalPosition(prev: TaskDto | undefined, next: TaskDto | undefined): number {
  if (prev && next) return (prev.position + next.position) / 2;
  if (prev) return prev.position + POSITION_STEP;
  if (next) return next.position - POSITION_STEP;
  return POSITION_STEP;
}

/**
 * Works out where a dropped card lands.
 *
 * `overId` is what the card was dropped on: another card's id, or a status (the column itself,
 * which means "the end of that column"). `placeAfterOver` only matters when dropping on a card in a
 * different column: true when the dragged card's centre is below the middle of that card.
 *
 * Inside one column the card takes the slot of the card it is dropped on (the same result as
 * dnd-kit's arrayMove), so moving down puts it after, and moving up puts it before.
 * Returns null when nothing would change.
 */
export function planMove(
  tasks: readonly TaskDto[],
  activeId: string,
  overId: string,
  placeAfterOver = false,
): MovePlan | null {
  if (activeId === overId) return null;
  const active = tasks.find((task) => task.id === activeId);
  if (!active) return null;

  const overTask = tasks.find((task) => task.id === overId);
  const targetStatus: TaskStatus | null = isTaskStatus(overId)
    ? overId
    : (overTask?.status ?? null);
  if (!targetStatus) return null;

  const column = sortByPosition(tasks.filter((task) => task.status === targetStatus));
  const others = column.filter((task) => task.id !== activeId);

  // Index at which the card is inserted into `others`.
  let index: number;
  if (!overTask) {
    index = others.length;
  } else if (overTask.status === active.status) {
    index = column.findIndex((task) => task.id === overTask.id);
  } else {
    index = others.findIndex((task) => task.id === overTask.id) + (placeAfterOver ? 1 : 0);
  }

  if (
    active.status === targetStatus &&
    column.findIndex((task) => task.id === activeId) === index
  ) {
    return null;
  }

  const prev = others[index - 1];
  const next = others[index];
  return {
    taskId: active.id,
    version: active.version,
    fromStatus: active.status,
    status: targetStatus,
    prevId: prev?.id,
    nextId: next?.id,
    position: provisionalPosition(prev, next),
  };
}

/** Request body for POST /tasks/:id/move. Neighbours are left out when there are none. */
export function toMoveBody(plan: MovePlan): MoveTaskInput {
  const body: MoveTaskInput = { version: plan.version, status: plan.status };
  if (plan.prevId) body.prevId = plan.prevId;
  if (plan.nextId) body.nextId = plan.nextId;
  return body;
}

/** True when the dragged card's top edge is below the middle of the card under it. */
export function isBelowMidpoint(
  dragged: { top: number; height: number } | null,
  over: { top: number; height: number },
): boolean {
  if (!dragged) return false;
  return dragged.top + dragged.height / 2 > over.top + over.height / 2;
}

/** The task list as it should look right after a drop, before the server confirms. */
export function applyOptimisticMove(tasks: readonly TaskDto[], plan: MovePlan): TaskDto[] {
  const moved = tasks.map((task) =>
    task.id === plan.taskId ? { ...task, status: plan.status, position: plan.position } : task,
  );
  return sortByPosition(withBlockedBy(moved));
}

// ---- merging server data into a cached list

/**
 * Puts a task from the server (an API response or a realtime event) into a list.
 * - A task we already have is replaced, unless our copy is newer (events can arrive out of order).
 * - An unknown task is only added when `insert` is true: a list filtered by search should not
 *   gain cards that were never part of that result.
 * Returns the very same array when nothing changed.
 */
export function mergeTask(
  tasks: readonly TaskDto[],
  task: TaskDto,
  { insert }: { insert: boolean },
): TaskDto[] {
  const existing = tasks.find((candidate) => candidate.id === task.id);
  if (existing && existing.version > task.version) return tasks as TaskDto[];
  if (!existing && !insert) return tasks as TaskDto[];
  const next = existing
    ? tasks.map((candidate) => (candidate.id === task.id ? task : candidate))
    : [...tasks, task];
  return sortByPosition(withBlockedBy(next));
}

/** Removes a task and forgets it as a prerequisite of the others (the server does the same). */
export function removeTask(tasks: readonly TaskDto[], id: string): TaskDto[] {
  const touched = tasks.some((task) => task.id === id || task.dependsOn.includes(id));
  if (!touched) return tasks as TaskDto[];
  return tasks
    .filter((task) => task.id !== id)
    .map((task) =>
      task.dependsOn.includes(id)
        ? {
            ...task,
            dependsOn: task.dependsOn.filter((dep) => dep !== id),
            blockedBy: task.blockedBy.filter((dep) => dep !== id),
          }
        : task,
    );
}
