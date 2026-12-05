import { ApiError } from '@/lib/api';

/** Maps an API error `code` to the sentence the user should read (or a function that builds it). */
export type ErrorMessages = Record<string, string | ((error: ApiError) => string)>;

export const GENERIC_ERROR = 'Something went wrong. Please try again.';

/**
 * Turns anything thrown by `api.*` into one readable sentence. Feature code passes the codes it
 * knows about; everything else falls back to sensible defaults, so raw JSON never reaches the UI.
 */
export function apiErrorMessage(error: unknown, messages: ErrorMessages = {}): string {
  if (!(error instanceof ApiError)) return GENERIC_ERROR;

  const custom = messages[error.code];
  if (custom) return typeof custom === 'function' ? custom(error) : custom;

  // status 0 is a network failure; the api client already words it for people.
  if (error.status === 0) return error.message;
  if (error.status === 403) return 'You do not have permission to do this.';
  if (error.status === 404) return 'That record no longer exists. It may have been removed.';
  if (error.status >= 500) return GENERIC_ERROR;
  if (error.code === 'VALIDATION_ERROR') {
    const first = firstValidationMessage(error.details);
    if (first) return first;
  }
  // Other 4xx messages are written for humans by the API ("Only approved invoices can be paid").
  return error.message || GENERIC_ERROR;
}

function firstValidationMessage(details: unknown): string | null {
  if (!Array.isArray(details)) return null;
  const first = details[0] as { path?: unknown; message?: unknown } | undefined;
  if (!first || typeof first.message !== 'string') return null;
  return typeof first.path === 'string' && first.path
    ? `${first.path}: ${first.message}`
    : first.message;
}

/** Reads a numeric field from an error's `details`, e.g. `detailNumber(error, 'current')`. */
export function detailNumber(error: ApiError, key: string): number | undefined {
  const details = error.details;
  if (typeof details !== 'object' || details === null) return undefined;
  const value = (details as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : undefined;
}

/** The latest server copy carried by a 409 VERSION_CONFLICT, or null when it is missing. */
export function conflictCurrent<T>(error: unknown): T | null {
  if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') return null;
  const details = error.details as { current?: T } | undefined;
  return details?.current ?? null;
}
