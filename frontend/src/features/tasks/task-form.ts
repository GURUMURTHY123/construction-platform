import { createTaskSchema, type TaskDto, type TaskPriority } from '@site/shared';
import type { TaskPatch } from './tasks-api';
import { toDateInputValue } from './task-utils';

/** What the drawer form holds. Dates are "YYYY-MM-DD" and "no assignee" is an empty string. */
export interface TaskDraft {
  title: string;
  description: string;
  priority: TaskPriority;
  dueDate: string;
  assigneeId: string;
  /** The outside crew doing the work; "" for none. */
  contractorId: string;
}

export type DraftErrors = Partial<Record<keyof TaskDraft, string>>;

export function toDraft(task: TaskDto): TaskDraft {
  return {
    title: task.title,
    description: task.description,
    priority: task.priority,
    dueDate: toDateInputValue(task.dueDate),
    assigneeId: task.assigneeId ?? '',
    contractorId: task.contractorId ?? '',
  };
}

/** Readable text for the issues the shared zod schema reports. */
function messageFor(field: 'title' | 'description', issue: { code: string }): string {
  if (field === 'title') {
    if (issue.code === 'too_small') return 'Use at least 2 characters.';
    if (issue.code === 'too_big') return 'Keep the title under 160 characters.';
  }
  if (field === 'description' && issue.code === 'too_big') {
    return 'Keep the description under 4000 characters.';
  }
  return 'This value is not valid.';
}

/** Checks a title with the same rule the API uses (trimmed, 2 to 160 characters). */
export function validateTitle(value: string): string | null {
  const result = createTaskSchema.shape.title.safeParse(value);
  if (result.success) return null;
  if (value.trim() === '') return 'Enter a title.';
  return messageFor('title', result.error.issues[0]!);
}

export function validateDraft(draft: TaskDraft): DraftErrors {
  const errors: DraftErrors = {};
  const title = validateTitle(draft.title);
  if (title) errors.title = title;

  const description = createTaskSchema.shape.description.safeParse(draft.description);
  if (!description.success)
    errors.description = messageFor('description', description.error.issues[0]!);

  if (draft.dueDate && Number.isNaN(Date.parse(draft.dueDate)))
    errors.dueDate = 'Pick a valid date.';
  return errors;
}

/** Only the fields that differ from the saved task: the API rejects unknown or unchanged-only bodies. */
export function buildPatch(task: TaskDto, draft: TaskDraft): TaskPatch {
  const patch: TaskPatch = {};
  const title = draft.title.trim();
  if (title !== task.title) patch.title = title;
  const description = draft.description.trim();
  if (description !== task.description) patch.description = description;
  if (draft.priority !== task.priority) patch.priority = draft.priority;
  if (draft.dueDate !== toDateInputValue(task.dueDate)) {
    patch.dueDate = draft.dueDate ? `${draft.dueDate}T00:00:00.000Z` : null;
  }
  if (draft.assigneeId !== (task.assigneeId ?? '')) patch.assigneeId = draft.assigneeId || null;
  if (draft.contractorId !== (task.contractorId ?? '')) {
    patch.contractorId = draft.contractorId || null;
  }
  return patch;
}

export function hasChanges(task: TaskDto, draft: TaskDraft): boolean {
  return Object.keys(buildPatch(task, draft)).length > 0;
}

/** True when the two id lists contain the same ids, in any order. */
export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}
