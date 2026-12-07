import { useEffect, type RefObject } from 'react';
import type { FieldErrors } from '@/lib/api-errors';
import { formatNumber } from '@/lib/format';

export type { FieldErrors };

/** The part of a zod issue we read. Declared here so the app does not import zod directly. */
interface Issue {
  code: string;
  path: Array<string | number>;
  message: string;
}

/** Anything with zod's `safeParse` shape, so the shared schemas can be passed straight in. */
interface SafeParsable<T> {
  safeParse(
    input: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: Issue[] } };
}

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

// zod's built-in wording ("String must contain at least 2 character(s)") is not for end users, but
// messages written by the shared schemas ("Must contain a letter") are, so only rewrite the former.
const DEFAULT_ZOD_MESSAGE = /^(String must|Number must|Invalid|Required|Expected)/;

function describeIssue(issue: Issue, label: string): string {
  const extra = issue as Issue & {
    received?: unknown;
    type?: string;
    minimum?: number;
    maximum?: number;
    inclusive?: boolean;
    validation?: unknown;
  };
  const custom = !DEFAULT_ZOD_MESSAGE.test(issue.message);

  switch (issue.code) {
    case 'invalid_type':
      return extra.received === 'undefined' || extra.received === 'null'
        ? `${label} is required`
        : `${label} is not valid`;
    case 'too_small':
      if (custom) return issue.message;
      if (extra.type === 'string') {
        return extra.minimum === 1
          ? `${label} is required`
          : `${label} must be at least ${extra.minimum} characters`;
      }
      return extra.inclusive === false
        ? `${label} must be greater than ${formatNumber(extra.minimum ?? 0)}`
        : `${label} must be at least ${formatNumber(extra.minimum ?? 0)}`;
    case 'too_big':
      if (custom) return issue.message;
      return extra.type === 'string'
        ? `${label} must be at most ${extra.maximum} characters`
        : `${label} must be at most ${formatNumber(extra.maximum ?? 0)}`;
    case 'invalid_string':
      if (extra.validation === 'email') return 'Enter a valid email address';
      return custom ? issue.message : `${label} is not valid`;
    case 'invalid_date':
      return `${label} must be a valid date`;
    default:
      return custom ? issue.message : `${label} is not valid`;
  }
}

/**
 * Runs a shared zod schema and returns either the parsed (and transformed) data or one readable
 * message per field. `labels` maps field names to the words shown to the user.
 */
export function validateInput<T>(
  schema: SafeParsable<T>,
  input: unknown,
  labels: Record<string, string> = {},
): ValidationResult<T> {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };

  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? '_form');
    const label = labels[field] ?? field;
    const raw = (input as Record<string, unknown> | null)?.[field];
    // An empty box reads better as "required" than as "must be at least 2 characters".
    const blank = typeof raw === 'string' && raw.trim() === '' && issue.code === 'too_small';
    // Show the first problem per field; fixing it reveals the next.
    errors[field] ??= blank ? `${label} is required` : describeIssue(issue, label);
  }
  return { ok: false, errors };
}

/** Empty or blank text is "not provided" (undefined); anything else becomes a number (maybe NaN). */
export function numberOrUndefined(text: string): number | undefined {
  return text.trim() === '' ? undefined : Number(text);
}

/** Empty text becomes undefined so optional schema fields are left out of the request. */
export function textOrUndefined(text: string): string | undefined {
  const trimmed = text.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** After a failed submit, move keyboard focus to the first invalid control so it can be fixed at once. */
export function useFocusFirstInvalid(formRef: RefObject<HTMLElement | null>, errors: FieldErrors) {
  const signature = Object.keys(errors).join('|');
  useEffect(() => {
    if (!signature) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [formRef, signature, errors]);
}
