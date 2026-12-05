import { ApiError } from '@/lib/api';

export interface ValidationIssue {
  path: ReadonlyArray<string | number>;
  message: string;
  code?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
}

/** The one piece of a zod schema these helpers need, so forms do not import zod themselves. */
export interface Validator<T> {
  safeParse(input: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: ReadonlyArray<ValidationIssue> };
      };
}

/** Field name to message. Forms render `errors[field]` under the matching control. */
export type FieldErrors = Record<string, string>;

/**
 * zod's built-in wording ("String must contain at least 2 character(s)") reads like a compiler
 * error, so the common cases are rephrased. Messages the schema wrote itself pass through.
 */
function friendlyMessage(issue: ValidationIssue): string {
  const { code, message } = issue;
  if (code === 'too_small' && message.startsWith('String must contain')) {
    return `Use at least ${issue.minimum} characters`;
  }
  if (code === 'too_big' && message.startsWith('String must contain')) {
    return `Use at most ${issue.maximum} characters`;
  }
  if (code === 'invalid_string' && message === 'Invalid email')
    return 'Enter a valid email address';
  return message;
}

/**
 * Runs the shared zod schema against the form values. Keeping the schema in one place means the
 * browser and the API can never disagree about what is valid. Only the first message per field is
 * kept, because one clear message beats a wall of red text.
 */
export function validateForm<T>(
  schema: Validator<T>,
  input: unknown,
): { data: T; errors?: undefined } | { data?: undefined; errors: FieldErrors } {
  const result = schema.safeParse(input);
  if (result.success) return { data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? '');
    if (field && !(field in errors)) errors[field] = friendlyMessage(issue);
  }
  return { errors };
}

/** Field messages from a 400 VALIDATION_ERROR response (`details: [{ path, message }]`). */
export function apiFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return {};
  if (!Array.isArray(error.details)) return {};
  const errors: FieldErrors = {};
  for (const item of error.details as Array<{ path?: unknown; message?: unknown }>) {
    const field = typeof item.path === 'string' ? (item.path.split('.')[0] ?? '') : '';
    if (field && typeof item.message === 'string' && !(field in errors)) {
      errors[field] = item.message;
    }
  }
  return errors;
}

/**
 * A sentence a person can act on. Feature-specific codes come in through `byCode`; everything else
 * falls back to the status, so a user never sees raw JSON or a stack trace.
 */
export function errorMessage(
  error: unknown,
  byCode: Record<string, string> = {},
  fallback = 'Something went wrong. Please try again.',
): string {
  if (!(error instanceof ApiError)) return fallback;
  const specific = byCode[error.code];
  if (specific) return specific;
  if (error.code === 'NETWORK_ERROR') return error.message;
  if (error.code === 'VALIDATION_ERROR')
    return 'Some of the details are not valid. Please check the form.';
  if (error.status === 403) return 'You do not have permission to do this.';
  if (error.status === 404) return 'That item no longer exists. Refresh and try again.';
  if (error.status === 429) return 'Too many requests. Wait a moment and try again.';
  if (error.status >= 500) return 'The server had a problem. Please try again in a moment.';
  return error.message || fallback;
}
