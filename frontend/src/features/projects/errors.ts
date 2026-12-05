import type { ProjectDto } from '@site/shared';
import { ApiError } from '@/lib/api';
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

/**
 * Turns anything thrown by the API client into a sentence a person can act on. `overrides` lets a
 * screen word a shared code for its own context (for example MILESTONE_LOCKED on a delete).
 */
export function describeError(error: unknown, overrides: Record<string, string> = {}): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  const override = overrides[error.code];
  if (override) return override;

  switch (error.code) {
    case 'MILESTONES_INCOMPLETE': {
      const open = isRecord(error.details) ? error.details.openMilestones : undefined;
      const count =
        typeof open === 'number' ? ` ${open} ${open === 1 ? 'is' : 'are'} still open.` : '';
      return `Finish every milestone before completing this project.${count}`;
    }
    case 'OUTSIDE_PROJECT_DATES':
      return `Phase dates must fall within the project dates${projectRangeSuffix(error.details)}.`;
    case 'MILESTONE_OUTSIDE_PROJECT':
      return `The due date must fall within the project dates${projectRangeSuffix(error.details)}.`;
    case 'VALIDATION_ERROR':
      return 'Some fields are not valid. Check the form and try again.';
    default:
      break;
  }

  const known = MESSAGES[error.code];
  if (known) return known;
  if (error.status === 0) return error.message;
  if (error.status === 403) return MESSAGES.FORBIDDEN!;
  if (error.status === 404) return MESSAGES.NOT_FOUND!;
  // 4xx messages come from our own API and are written for people; 5xx may carry internals.
  return error.status >= 400 && error.status < 500
    ? error.message
    : 'Something went wrong on our side. Please try again.';
}

/** Per-field messages from a 400 VALIDATION_ERROR (`details` is `[{ path, message }]`). */
export function fieldErrorsFromApi(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return {};
  if (!Array.isArray(error.details)) return {};
  const result: Record<string, string> = {};
  for (const item of error.details as unknown[]) {
    if (!isRecord(item)) continue;
    const { path, message } = item;
    if (typeof path === 'string' && typeof message === 'string' && !(path in result)) {
      result[path] = message;
    }
  }
  return result;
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
