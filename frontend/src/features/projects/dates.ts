/**
 * Project, phase and milestone dates are calendar days stored at midnight UTC. Formatting them in
 * the viewer's time zone would show the previous day west of UTC, so every helper here works in UTC.
 */
const DAY_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "5 Dec 2026"; an em dash for missing or invalid input. */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : DAY_FORMAT.format(date);
}

export function formatDayRange(startIso: string, endIso: string): string {
  return `${formatDay(startIso)} – ${formatDay(endIso)}`;
}

/** The value an <input type="date"> expects: "2026-12-05". */
export function toDateInput(iso: string): string {
  return iso.slice(0, 10);
}

/** Today's calendar day in the viewer's own time zone, as "YYYY-MM-DD". */
export function todayInput(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** A milestone is overdue once its due day has passed and it is not completed. */
export function isOverdue(dueIso: string, status: string, now: Date = new Date()): boolean {
  return status !== 'COMPLETED' && toDateInput(dueIso) < todayInput(now);
}

/** Whole days between two ISO dates, inclusive of both ends. */
export function daysBetween(startIso: string, endIso: string): number {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(0, Math.round(ms / 86_400_000)) + 1;
}
