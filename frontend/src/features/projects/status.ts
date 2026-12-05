import type { MilestoneStatus, ProjectRole, ProjectStatus } from '@site/shared';
import type { Tone } from '@/components/ui';

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: 'Planning',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const PROJECT_STATUS_TONES: Record<ProjectStatus, Tone> = {
  PLANNING: 'info',
  ACTIVE: 'success',
  ON_HOLD: 'warning',
  COMPLETED: 'brand',
  CANCELLED: 'neutral',
};

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  PENDING: 'Pending',
  READY_FOR_REVIEW: 'Ready for review',
  COMPLETED: 'Completed',
};

export const MILESTONE_STATUS_TONES: Record<MilestoneStatus, Tone> = {
  PENDING: 'neutral',
  READY_FOR_REVIEW: 'info',
  COMPLETED: 'success',
};

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  MANAGER: 'Manager',
  ENGINEER: 'Engineer',
};

/** COMPLETED and CANCELLED projects are read-only on the server (PROJECT_CLOSED). */
export function isClosedStatus(status: ProjectStatus): boolean {
  return status === 'COMPLETED' || status === 'CANCELLED';
}
