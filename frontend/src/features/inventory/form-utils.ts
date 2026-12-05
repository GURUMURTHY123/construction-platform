import { useEffect, type RefObject } from 'react';
import { ApiError } from '@/lib/api';

/** Field name -> message. A key that is absent means the field is valid. */
export type FieldErrors = Record<string, string>;

interface IssueLike {
  path: ReadonlyArray<PropertyKey>;
  message: string;
}

/**
 * Turns zod issues into one message per top-level field. The shared schemas are the source of truth
 * for the rules; `fallbacks` replaces zod's technical default text ("Number must be greater than...")
 * with a sentence a person can act on. Messages the schema wrote itself are kept (no fallback given).
 */
export function issuesToErrors(
  issues: readonly IssueLike[],
  fallbacks: Record<string, string> = {},
): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const field = String(issue.path[0] ?? '');
    if (field && !(field in errors)) errors[field] = fallbacks[field] ?? issue.message;
  }
  return errors;
}

/** Text from a number input: '' means "not filled in" (undefined); anything else becomes a number. */
export function numberFrom(text: string): number | undefined {
  const trimmed = text.trim();
  return trimmed === '' ? undefined : Number(trimmed);
}

/** The server's VALIDATION_ERROR lists `{ path, message }` entries; map them onto form fields. */
export function serverFieldErrors(error: ApiError): FieldErrors {
  if (error.code !== 'VALIDATION_ERROR' || !Array.isArray(error.details)) return {};
  const errors: FieldErrors = {};
  for (const entry of error.details as Array<{ path?: unknown; message?: unknown }>) {
    const field = typeof entry.path === 'string' ? (entry.path.split('.')[0] ?? '') : '';
    if (field && typeof entry.message === 'string' && !(field in errors)) {
      errors[field] = entry.message;
    }
  }
  return errors;
}

const GENERIC_MESSAGE = 'Something went wrong on our side. Please try again in a moment.';

/**
 * A readable message for any failure. Expected 4xx errors already carry a human sentence from the
 * server, but a 5xx can carry internals (request ids), so those are replaced by a generic line.
 */
export function describeError(error: unknown, fallback = GENERIC_MESSAGE): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return error.message;
    if (error.status >= 500) return fallback;
    return error.message || fallback;
  }
  return fallback;
}

/** Narrow `details` (typed unknown) to an object so callers can read named properties safely. */
export function detailsOf(error: unknown): Record<string, unknown> {
  if (error instanceof ApiError && typeof error.details === 'object' && error.details !== null) {
    return error.details as Record<string, unknown>;
  }
  return {};
}

/** After a failed submit, move keyboard focus to the first invalid control so it can be fixed at once. */
export function useFocusFirstInvalid(formRef: RefObject<HTMLElement | null>, errors: FieldErrors) {
  const signature = Object.keys(errors).join('|');
  useEffect(() => {
    if (!signature) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [formRef, signature, errors]);
}

/**
 * A fresh UUID for the Idempotency-Key header. `crypto.randomUUID` only exists in secure contexts
 * (https or localhost), so a plain-http preview deployment needs the fallback.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
