import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { humanize } from './labels';

/** Shown in place of null, undefined and blank values. */
export const EMPTY_VALUE = 'empty';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;
const ENUM_VALUE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$|^[A-Z]{2,}$/;

/** How many list items to spell out before collapsing the rest into "+N more". */
const MAX_LIST_ITEMS = 5;
/** Objects nested deeper than this are summarised, so a diff never becomes a data dump. */
const MAX_DEPTH = 2;

export function isEmptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

/**
 * Turns an audited value into text a person can read: dates as dates, flags as Yes/No, enum codes
 * as words, lists and small objects as short comma-separated text. Never raw JSON.
 */
export function formatAuditValue(value: unknown, depth = 0): string {
  if (isEmptyValue(value)) return EMPTY_VALUE;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return formatNumber(value);

  if (typeof value === 'string') {
    const dateOnly = DATE_ONLY.exec(value);
    // Build a local date from the parts: parsing "2026-12-05" directly would be UTC midnight and
    // could show the previous day west of Greenwich.
    if (dateOnly) return formatDate(new Date(+dateOnly[1]!, +dateOnly[2]! - 1, +dateOnly[3]!));
    if (DATE_TIME.test(value)) return formatDateTime(value);
    if (ENUM_VALUE.test(value)) return humanize(value);
    return value;
  }

  if (Array.isArray(value)) {
    const shown = value.slice(0, MAX_LIST_ITEMS).map((item) => formatAuditValue(item, depth + 1));
    const extra = value.length - shown.length;
    return extra > 0 ? `${shown.join(', ')} +${extra} more` : shown.join(', ');
  }

  if (typeof value === 'object') {
    if (depth >= MAX_DEPTH) return 'details';
    const parts = Object.entries(value as Record<string, unknown>)
      .filter(([, inner]) => !isEmptyValue(inner))
      .map(([key, inner]) => `${humanize(key)}: ${formatAuditValue(inner, depth + 1)}`);
    return parts.length > 0 ? parts.join('; ') : EMPTY_VALUE;
  }

  return String(value);
}
