import { ApiError } from '@/lib/api';

/**
 * Turning API failures into words people can act on. Every screen uses these, so a user never sees raw
 * JSON or a stack trace, and the same failure reads the same way everywhere.
 */

/** Field name -> message. A key that is absent means the field is valid. */
export type FieldErrors = Record<string, string>;

/** Maps an API error `code` to the sentence to show (or a function that builds it from the error). */
export type ErrorMessages = Record<string, string | ((error: ApiError) => string)>;

export const GENERIC_ERROR = 'Something went wrong. Please try again.';

/**
 * One readable sentence for anything thrown by `api.*`. Screens pass the codes they know about;
 * everything else falls back by status. Our own 4xx messages are written for people, so they are
 * shown as they are; a 5xx (or a non-API failure) gets `fallback`, which a screen can word for its
 * own action ("The material could not be saved…").
 */
export function apiErrorMessage(
  error: unknown,
  messages: ErrorMessages = {},
  fallback = GENERIC_ERROR,
): string {
  if (!(error instanceof ApiError)) return fallback;

  const custom = messages[error.code];
  if (custom) return typeof custom === 'function' ? custom(error) : custom;

  // status 0 is a network failure; the api client already words it for people.
  if (error.status === 0) return error.message;
  if (error.status === 403) return 'You do not have permission to do this.';
  if (error.status === 404) return 'That record no longer exists. It may have been removed.';
  if (error.status === 429) return 'Too many requests. Wait a moment and try again.';
  if (error.status >= 500) return fallback;
  if (error.code === 'VALIDATION_ERROR') {
    const first = firstValidationMessage(error.details);
    if (first) return first;
  }
  return error.message || fallback;
}

function firstValidationMessage(details: unknown): string | null {
  if (!Array.isArray(details)) return null;
  const first = details[0] as { path?: unknown; message?: unknown } | undefined;
  if (!first || typeof first.message !== 'string') return null;
  return typeof first.path === 'string' && first.path
    ? `${first.path}: ${first.message}`
    : first.message;
}

/**
 * Field messages from a 400 VALIDATION_ERROR (`details: [{ path, message }]`). By default a nested
 * path such as "location.city" is filed under its top-level field ("location"); pass `fullPath` for
 * forms whose fields are keyed by the dotted path.
 */
export function apiFieldErrors(error: unknown, { fullPath = false } = {}): FieldErrors {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return {};
  if (!Array.isArray(error.details)) return {};
  const errors: FieldErrors = {};
  for (const item of error.details as Array<{ path?: unknown; message?: unknown }>) {
    if (typeof item.path !== 'string' || typeof item.message !== 'string') continue;
    const field = fullPath ? item.path : (item.path.split('.')[0] ?? '');
    if (field && !(field in errors)) errors[field] = item.message;
  }
  return errors;
}

/** An error's `details` as an object, so callers can read named properties safely. */
export function detailsOf(error: unknown): Record<string, unknown> {
  if (!(error instanceof ApiError)) return {};
  const details = error.details;
  return typeof details === 'object' && details !== null && !Array.isArray(details)
    ? (details as Record<string, unknown>)
    : {};
}

/** A numeric field from an error's `details`, e.g. `detailNumber(error, 'available')`. */
export function detailNumber(error: unknown, key: string): number | undefined {
  const value = detailsOf(error)[key];
  return typeof value === 'number' ? value : undefined;
}

/** The latest server copy carried by a 409 VERSION_CONFLICT, or null when it is missing. */
export function conflictCurrent<T>(error: unknown): T | null {
  if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') return null;
  const current = detailsOf(error).current;
  return current ? (current as T) : null;
}
