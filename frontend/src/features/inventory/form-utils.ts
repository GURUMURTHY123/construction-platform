import type { FieldErrors } from '@/lib/api-errors';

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
