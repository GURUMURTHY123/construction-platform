import { describe, expect, it } from 'vitest';
import { createProjectSchema } from '@site/shared';
import { ApiError } from '@/lib/api';
import { daysBetween, formatDay, isOverdue, todayInput, toDateInput } from './dates';
import { currentProjectFromConflict, describeError } from './errors';
import { validateWith } from './forms';
import { makeProject } from './test-fixtures';
import { timelineLayout } from './components/GanttView';
import { apiFieldErrors } from '@/lib/api-errors';

describe('dates', () => {
  it('formats calendar days in UTC so the day never shifts with the viewer time zone', () => {
    expect(formatDay('2026-03-01T00:00:00.000Z')).toBe('1 Mar 2026');
    expect(toDateInput('2026-03-01T00:00:00.000Z')).toBe('2026-03-01');
    expect(formatDay(null)).toBe('—');
    expect(formatDay('not a date')).toBe('—');
  });

  it('treats a milestone as overdue only after its due day, and never once completed', () => {
    const now = new Date(2026, 5, 15, 10, 0, 0); // 15 Jun 2026, local time
    expect(todayInput(now)).toBe('2026-06-15');
    expect(isOverdue('2026-06-14T00:00:00.000Z', 'PENDING', now)).toBe(true);
    expect(isOverdue('2026-06-15T00:00:00.000Z', 'PENDING', now)).toBe(false);
    expect(isOverdue('2026-06-14T00:00:00.000Z', 'READY_FOR_REVIEW', now)).toBe(true);
    expect(isOverdue('2026-06-14T00:00:00.000Z', 'COMPLETED', now)).toBe(false);
  });

  it('counts the days between two dates inclusively', () => {
    expect(daysBetween('2026-01-01T00:00:00.000Z', '2026-01-10T00:00:00.000Z')).toBe(10);
  });
});

describe('describeError', () => {
  it('uses the feature wording for known codes and ignores the raw server text', () => {
    const error = new ApiError(
      422,
      'INVALID_TRANSITION',
      'Cannot move a project from ACTIVE to PLANNING',
    );
    expect(describeError(error)).toBe('That status change is not allowed from the current status.');
  });

  it('lets a screen override the wording for a code', () => {
    const error = new ApiError(404, 'NOT_FOUND', 'x');
    expect(describeError(error, { NOT_FOUND: 'Custom' })).toBe('Custom');
  });

  it('falls back by status for unknown codes and never leaks server internals', () => {
    expect(describeError(new ApiError(403, 'SOMETHING', 'x'))).toBe(
      'You do not have permission to do this.',
    );
    expect(describeError(new ApiError(500, 'INTERNAL_ERROR', 'stack trace here'))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(describeError(new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server.'))).toBe(
      'Cannot reach the server.',
    );
    expect(describeError(new Error('boom'))).toBe('Something went wrong. Please try again.');
  });

  it('extracts per-field messages from a validation error and the project from a 409', () => {
    const validation = new ApiError(400, 'VALIDATION_ERROR', 'bad', [
      { path: 'name', message: 'Too short' },
    ]);
    expect(apiFieldErrors(validation, { fullPath: true })).toEqual({ name: 'Too short' });
    expect(apiFieldErrors(new ApiError(500, 'X', 'y'), { fullPath: true })).toEqual({});

    const current = makeProject({ version: 8 });
    const conflict = new ApiError(409, 'VERSION_CONFLICT', 'x', { current });
    expect(currentProjectFromConflict(conflict)?.version).toBe(8);
    expect(currentProjectFromConflict(new ApiError(409, 'VERSION_CONFLICT', 'x', {}))).toBeNull();
  });
});

describe('validateWith', () => {
  it('returns friendly per-field messages from the shared schema', () => {
    const result = validateWith(createProjectSchema, {
      name: 'ab',
      description: '',
      location: { address: '', city: 'Pune' },
      budget: -1,
      startDate: '2026-01-01',
      expectedEndDate: '',
      team: [],
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.errors).toMatchObject({
      name: 'Name must be at least 3 characters',
      'location.address': 'Address is required',
      budget: 'Budget cannot be negative',
      expectedEndDate: 'End date is required',
    });
  });
});

describe('timelineLayout', () => {
  it('places phases and milestones on one shared axis', () => {
    const phase = (id: string, startDate: string, endDate: string) => ({
      id,
      projectId: 'p',
      name: id,
      order: 1,
      startDate,
      endDate,
    });
    const rows = timelineLayout(
      [phase('a', '2027-01-01', '2027-01-11'), phase('b', '2027-01-11', '2027-01-21')],
      new Map([
        [
          'b',
          [
            {
              id: 'm',
              projectId: 'p',
              phaseId: 'b',
              name: 'Handover',
              dueDate: '2027-01-21',
              status: 'PENDING' as const,
              completedAt: null,
            },
          ],
        ],
      ]),
    );
    expect(rows.map((row) => [row.left, row.width])).toEqual([
      [0, 50],
      [50, 50],
    ]);
    expect(rows[1]!.milestones[0]!.left).toBe(100);
    expect(timelineLayout([], new Map())).toEqual([]);
  });
});
