import type { TaskDto } from '@site/shared';
import { ApiError } from '@/lib/api';

export interface ErrorMessage {
  title: string;
  description?: string;
}

/** Where the failed request came from; the same server code reads differently in each place. */
export type ErrorContext = 'move' | 'edit' | 'dependencies' | 'comment' | 'delete' | 'create';

interface TaskSummary {
  id: string;
  title: string;
  status?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads `details[key]` (an array of { id, title, status }) without trusting its shape. */
export function readSummaries(details: unknown, key: string): TaskSummary[] {
  if (!isRecord(details)) return [];
  const list = details[key];
  if (!Array.isArray(list)) return [];
  return list.flatMap((item): TaskSummary[] => {
    if (!isRecord(item) || typeof item.title !== 'string') return [];
    return [{ id: String(item.id ?? ''), title: item.title }];
  });
}

/** The server's current copy of a task, sent along with a 409 VERSION_CONFLICT. */
export function readCurrentTask(error: unknown): TaskDto | null {
  if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') return null;
  if (!isRecord(error.details) || !isRecord(error.details.current)) return null;
  const current = error.details.current;
  return typeof current.id === 'string' && typeof current.version === 'number'
    ? (current as unknown as TaskDto) // the server sends a TaskDto here; the guards above check its key fields
    : null;
}

export function isVersionConflict(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'VERSION_CONFLICT';
}

function titles(list: TaskSummary[]): string {
  return list.map((item) => item.title).join(', ');
}

/** Turns an API failure into text a person can act on. Never shows raw JSON or status codes. */
export function describeTaskError(error: unknown, context: ErrorContext = 'edit'): ErrorMessage {
  if (!(error instanceof ApiError)) {
    return { title: 'Something went wrong', description: 'Please try again in a moment.' };
  }

  switch (error.code) {
    case 'VERSION_CONFLICT':
      return {
        title: 'Updated by someone else',
        description: 'This task changed while you were working. The latest version is now shown.',
      };
    case 'DEPENDENCY_INCOMPLETE': {
      const blockers = readSummaries(error.details, 'blockers');
      if (context === 'dependencies') {
        return {
          title: 'Prerequisites are not finished',
          description: blockers.length
            ? `A completed task cannot depend on unfinished tasks: ${titles(blockers)}`
            : error.message,
        };
      }
      return {
        title: 'This task is blocked',
        description: blockers.length ? `Finish these first: ${titles(blockers)}` : error.message,
      };
    }
    case 'DEPENDENT_COMPLETED': {
      const dependents = readSummaries(error.details, 'dependents');
      return {
        title: 'Other tasks depend on this one',
        description: dependents.length
          ? `Reopen these first: ${titles(dependents)}`
          : error.message,
      };
    }
    case 'DEPENDENCY_CHANGED':
      return { title: 'A related task changed, try again' };
    case 'DEPENDENCY_CYCLE':
      return {
        title: 'Circular dependency',
        description: 'Those prerequisites would make tasks wait on each other. Remove one of them.',
      };
    case 'DEPENDENCY_SELF':
      return { title: 'A task cannot depend on itself' };
    case 'DEPENDENCY_INVALID':
      return {
        title: 'Prerequisite not found',
        description: 'Every prerequisite must be an existing task of this project.',
      };
    case 'INVALID_NEIGHBOR':
      return {
        title: 'The board changed',
        description: 'Cards moved while you were dragging. The board has been refreshed.',
      };
    case 'CONTRACTOR_NOT_ASSIGNED':
      return {
        title: 'Cannot give this task to that contractor',
        description:
          'The contractor must have an active assignment on this project (Contractors → Assign to project).',
      };
    case 'ASSIGNEE_NOT_ON_TEAM':
      return {
        title: 'Cannot assign this person',
        description: 'The assignee must be an active member of the project team.',
      };
  }

  if (error.status === 0) return { title: 'Cannot reach the server', description: error.message };
  if (error.status === 403) return { title: 'Not allowed', description: error.message };
  if (error.status === 404) {
    return { title: 'Task not found', description: 'It may have been deleted by someone else.' };
  }
  const verb: Record<ErrorContext, string> = {
    move: 'Could not move the task',
    edit: 'Could not save your changes',
    dependencies: 'Could not save dependencies',
    comment: 'Could not post your comment',
    delete: 'Could not delete the task',
    create: 'Could not create the task',
  };
  return {
    title: verb[context],
    description:
      error.status >= 500 || error.code === 'UNKNOWN_ERROR'
        ? 'Something went wrong on our side. Please try again.'
        : error.message,
  };
}
