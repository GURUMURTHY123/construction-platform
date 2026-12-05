const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/** Midnight (UTC) of the day `now` falls on: plan dates are whole days. */
export function startOfDay(now: Date): Date {
  return new Date(Math.floor(now.getTime() / MILLISECONDS_PER_DAY) * MILLISECONDS_PER_DAY);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MILLISECONDS_PER_DAY);
}

/** Round an amount to the nearest `step` (for tidy-looking money). */
export function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}
