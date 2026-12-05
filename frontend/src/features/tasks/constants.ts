import type { TaskPriority, TaskStatus } from '@site/shared';
import type { Tone } from '@/components/ui';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  REVIEW: 'In review',
  DONE: 'Done',
};

/** Tone of the status chip; the column dot on the board uses the matching colour. */
export const STATUS_TONES: Record<TaskStatus, Tone> = {
  TODO: 'neutral',
  IN_PROGRESS: 'info',
  REVIEW: 'warning',
  DONE: 'success',
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export const PRIORITY_TONES: Record<TaskPriority, Tone> = {
  LOW: 'neutral',
  MEDIUM: 'info',
  HIGH: 'warning',
  URGENT: 'danger',
};

/** Gap the server leaves between card positions; the optimistic move uses the same step. */
export const POSITION_STEP = 1024;
