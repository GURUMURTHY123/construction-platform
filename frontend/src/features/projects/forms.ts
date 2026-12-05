import type { z } from 'zod';

export type FieldErrors = Record<string, string>;

const LABELS: Record<string, string> = {
  name: 'Name',
  description: 'Description',
  'location.address': 'Address',
  'location.city': 'City',
  budget: 'Budget',
  startDate: 'Start date',
  expectedEndDate: 'End date',
  endDate: 'End date',
  dueDate: 'Due date',
  phaseId: 'Phase',
};

function valueAt(input: unknown, path: Array<string | number>): unknown {
  let current = input;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

/** Turns a zod issue into a sentence. zod's own wording ("String must contain...") is for developers. */
function messageFor(issue: z.ZodIssue, label: string, input: unknown): string {
  const value = valueAt(input, issue.path);
  if (value === undefined || value === '') return `${label} is required`;

  switch (issue.code) {
    case 'too_small':
      if (issue.type === 'number') {
        return issue.minimum === 0
          ? `${label} cannot be negative`
          : `${label} must be at least ${String(issue.minimum)}`;
      }
      return `${label} must be at least ${String(issue.minimum)} characters`;
    case 'too_big':
      return issue.type === 'number'
        ? `${label} is too large`
        : `${label} must be at most ${String(issue.maximum)} characters`;
    case 'invalid_type':
      return issue.received === 'nan' ? `${label} must be a number` : `${label} is not valid`;
    case 'invalid_date':
      return `Enter a valid ${label.toLowerCase()}`;
    case 'custom':
      // The only cross-field rule in these schemas is "end on or after start".
      return `${label} must be on or after the start date`;
    default:
      return `${label} is not valid`;
  }
}

export type ValidationResult<T> =
  { success: true; data: T } | { success: false; errors: FieldErrors };

/**
 * Runs one of the shared zod schemas (the same ones the API uses) and returns per-field messages
 * keyed by dotted path, such as "location.city". The first message for a field wins.
 */
export function validateWith<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  input: unknown,
): ValidationResult<T> {
  const result = schema.safeParse(input);
  if (result.success) return { success: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.');
    if (key in errors) continue;
    errors[key] = messageFor(issue, LABELS[key] ?? 'This field', input);
  }
  return { success: false, errors };
}

/** Budget text to a number. Empty stays undefined ("required"); junk becomes NaN ("must be a number"). */
export function parseMoney(text: string): number | undefined {
  const trimmed = text.trim();
  return trimmed === '' ? undefined : Number(trimmed);
}
