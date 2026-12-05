import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatRelative,
  initials,
  plural,
} from './format';

describe('format helpers', () => {
  it('formats currency as INR with Indian digit grouping by default', () => {
    expect(formatCurrency(1250000)).toBe('₹12,50,000');
    expect(formatCurrency(99.5)).toBe('₹99.5');
  });

  it('supports another currency and locale', () => {
    expect(formatCurrency(1234.5, { currency: 'USD', locale: 'en-US' })).toBe('$1,234.5');
  });

  it('formats numbers with the locale grouping', () => {
    expect(formatNumber(1234567)).toBe('12,34,567');
  });

  it('formats dates and shows a dash for invalid input', () => {
    expect(formatDate('2026-12-05T10:00:00Z')).toBe('5 Dec 2026');
    expect(formatDate('not a date')).toBe('—');
    expect(formatDate(null)).toBe('—');
    expect(formatDateTime('2026-12-05T10:00:00Z')).toContain('5 Dec 2026');
  });

  it('formats relative time in both directions', () => {
    const now = new Date('2026-12-05T12:00:00Z').getTime();
    expect(formatRelative('2026-12-05T09:00:00Z', now)).toBe('3 hours ago');
    expect(formatRelative('2026-12-07T12:00:00Z', now)).toBe('in 2 days');
    expect(formatRelative('2026-12-05T12:00:20Z', now)).toBe('in 20 seconds');
  });

  it('builds initials from the first and last word', () => {
    expect(initials('Asha Rao')).toBe('AR');
    expect(initials('  madonna ')).toBe('M');
    expect(initials('Anil Kumar Singh')).toBe('AS');
    expect(initials('')).toBe('?');
  });

  it('pluralizes with the count', () => {
    expect(plural(1, 'task')).toBe('1 task');
    expect(plural(3, 'task')).toBe('3 tasks');
    expect(plural(2, 'person', 'people')).toBe('2 people');
  });
});
