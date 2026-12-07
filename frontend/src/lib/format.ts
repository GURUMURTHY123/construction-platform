const DEFAULT_LOCALE = 'en-IN';
const DEFAULT_CURRENCY = 'INR';

type DateInput = Date | string | number;

function toDate(input: DateInput): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface CurrencyOptions {
  currency?: string;
  locale?: string;
  /** 1.2L, 3.4Cr style short form for dashboards. */
  compact?: boolean;
}

export function formatCurrency(
  value: number,
  { currency = DEFAULT_CURRENCY, locale = DEFAULT_LOCALE, compact = false }: CurrencyOptions = {},
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: compact ? 'compact' : 'standard',
    minimumFractionDigits: 0,
    maximumFractionDigits: compact ? 1 : 2,
  }).format(value);
}

export function formatNumber(value: number, locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** "5 Dec 2026". Returns an em dash for missing or invalid input. */
export function formatDate(input: DateInput | null | undefined, locale = DEFAULT_LOCALE): string {
  const date = input == null ? null : toDate(input);
  if (!date) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** "5 Dec 2026, 4:30 pm". */
export function formatDateTime(
  input: DateInput | null | undefined,
  locale = DEFAULT_LOCALE,
): string {
  const date = input == null ? null : toDate(input);
  if (!date) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

const RELATIVE_UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; seconds: number }> = [
  { unit: 'year', seconds: 60 * 60 * 24 * 365 },
  { unit: 'month', seconds: 60 * 60 * 24 * 30 },
  { unit: 'week', seconds: 60 * 60 * 24 * 7 },
  { unit: 'day', seconds: 60 * 60 * 24 },
  { unit: 'hour', seconds: 60 * 60 },
  { unit: 'minute', seconds: 60 },
];

/** "3 hours ago", "in 2 days", "now". `now` is injectable for tests. */
export function formatRelative(
  input: DateInput,
  now: number = Date.now(),
  locale = DEFAULT_LOCALE,
): string {
  const date = toDate(input);
  if (!date) return '—';
  const diffSeconds = Math.round((date.getTime() - now) / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const { unit, seconds } of RELATIVE_UNITS) {
    if (Math.abs(diffSeconds) >= seconds) {
      return formatter.format(Math.trunc(diffSeconds / seconds), unit);
    }
  }
  return formatter.format(diffSeconds, 'second');
}

/** Up to two initials: "Asha Rao" -> "AR", "madonna" -> "M". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** plural(3, 'task') -> "3 tasks"; plural(1, 'task') -> "1 task"; plural(2, 'person', 'people'). */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}

/** 1536 -> "1.5 KB". Uses 1024-based units, like most file managers. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}
