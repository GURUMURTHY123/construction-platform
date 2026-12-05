import type { SessionUser, TaskDto } from '@site/shared';

/** Same rule as the API's TaskPolicy: a contractor profile id or the CONTRACTOR role. */
export function isContractorUser(user: SessionUser | null): boolean {
  return user !== null && (user.contractorId !== null || user.roleKey === 'CONTRACTOR');
}

/** "2026-12-05" for a local date, comparable as a string. */
export function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Due dates are stored as UTC midnight of the chosen day. Reading the UTC date keeps the day the
 * user picked, whatever time zone the browser is in.
 */
export function toDateInputValue(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

export function formatDueDate(iso: string | null): string {
  if (!iso) return 'No due date';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No due date';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Overdue means the due day has passed and the task is not done. A task due today is not overdue. */
export function isOverdue(task: Pick<TaskDto, 'dueDate' | 'status'>, now = new Date()): boolean {
  if (!task.dueDate || task.status === 'DONE') return false;
  return toDateInputValue(task.dueDate) < localDateKey(now);
}
