import type { ProjectDto } from '@site/shared';
import { ApiError } from '@/lib/api';
import { apiErrorMessage, detailsOf, type ErrorMessages } from '@/lib/api-errors';
import { formatDay } from './dates';

/** Plain-language text for every error code this feature can hit. The server codes are the contract. */
const MESSAGES: Record<string, string> = {
  INVALID_TRANSITION: 'That status change is not allowed from the current status.',
  VERSION_CONFLICT: 'Someone else changed this project. Reload to see the latest version.',
  PROJECT_CLOSED: 'This project is closed, so it can no longer be edited or planned.',
  INVALID_DATES: 'The end date must be on or after the start date.',
  TEAM_MEMBER_INVALID: 'Team members must be active internal users of your organization.',
  PHASE_HAS_MILESTONES: 'This phase still has milestones. Move or delete them first.',
  MILESTONE_LOCKED:
    'Only pending milestones can be changed. This one is already in review or done.',
  PHASE_NOT_IN_PROJECT:
    'That phase does not belong to this project. Refresh the page and try again.',
  TASKS_INCOMPLETE:
    'Every task linked to this milestone must be Done before you can request completion.',
  NOT_FOUND: 'That item no longer exists. It may have been deleted by someone else.',
  FORBIDDEN: 'You do not have permission to do that.',
};

interface DateRangeDetails {
  projectStart?: string;
  projectEnd?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** " (1 Jan 2026 – 31 Dec 2026)" when the server told us the project dates, otherwise "". */
function projectRangeSuffix(details: unknown): string {
  if (!isRecord(details)) return '';
  const { projectStart, projectEnd } = details as DateRangeDetails;
  if (typeof projectStart !== 'string' || typeof projectEnd !== 'string') return '';
  return ` (${formatDay(projectStart)} – ${formatDay(projectEnd)})`;
}

const PROJECT_MESSAGES: ErrorMessages = {
  ...MESSAGES,
  MILESTONES_INCOMPLETE: (error) => {
    const open = detailsOf(error).openMilestones;
    const count =
      typeof open === 'number' ? ` ${open} ${open === 1 ? 'is' : 'are'} still open.` : '';
    return `Finish every milestone before completing this project.${count}`;
  },
  OUTSIDE_PROJECT_DATES: (error) =>
    `Phase dates must fall within the project dates${projectRangeSuffix(error.details)}.`,
  MILESTONE_OUTSIDE_PROJECT: (error) =>
    `The due date must fall within the project dates${projectRangeSuffix(error.details)}.`,
  VALIDATION_ERROR: 'Some fields are not valid. Check the form and try again.',
};

/**
 * Turns anything thrown by the API client into a sentence a person can act on, using this feature's
 * wording for project codes. `overrides` lets a screen word a shared code for its own context (for
 * example MILESTONE_LOCKED on a delete).
 */
export function describeError(error: unknown, overrides: Record<string, string> = {}): string {
  return apiErrorMessage(error, { ...PROJECT_MESSAGES, ...overrides });
}

/** The server's copy of the project sent with a 409, or null when it is missing or malformed. */
export function currentProjectFromConflict(error: unknown): ProjectDto | null {
  if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') return null;
  if (!isRecord(error.details)) return null;
  const current = error.details.current;
  if (!isRecord(current)) return null;
  const looksLikeProject =
    typeof current.id === 'string' &&
    typeof current.version === 'number' &&
    typeof current.name === 'string' &&
    isRecord(current.location);
  return looksLikeProject ? (current as unknown as ProjectDto) : null;
}
