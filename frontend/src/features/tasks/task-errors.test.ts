import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { describeTaskError, readCurrentTask } from './task-errors';
import { buildPatch, toDraft } from './task-form';
import { makeTask } from './test-fixtures';

describe('error messages', () => {
  const error = (status: number, code: string, message: string, details?: unknown) =>
    new ApiError(status, code, message, details);

  it('lists the blockers for DEPENDENCY_INCOMPLETE', () => {
    const message = describeTaskError(
      error(422, 'DEPENDENCY_INCOMPLETE', 'x', {
        blockers: [
          { id: '1', title: 'Pour slab', status: 'TODO' },
          { id: '2', title: 'Fix rebar', status: 'REVIEW' },
        ],
      }),
      'move',
    );
    expect(message.description).toBe('Finish these first: Pour slab, Fix rebar');
  });

  it('reads the current task out of a version conflict, and only then', () => {
    const current = makeTask({ id: 'a', version: 7 });
    expect(readCurrentTask(error(409, 'VERSION_CONFLICT', 'x', { current }))?.version).toBe(7);
    expect(readCurrentTask(error(409, 'VERSION_CONFLICT', 'x', {}))).toBeNull();
    expect(readCurrentTask(error(422, 'OTHER', 'x', { current }))).toBeNull();
  });
});

describe('giving a task to a contractor', () => {
  it('sends only the contractor change, null to remove it, and explains a refusal', () => {
    const task = makeTask({ contractorId: null });
    const draft = { ...toDraft(task), contractorId: 'c0ffee00c0ffee00c0ffee00' };
    expect(buildPatch(task, draft)).toEqual({ contractorId: 'c0ffee00c0ffee00c0ffee00' });

    const assigned = makeTask({ contractorId: 'c0ffee00c0ffee00c0ffee00' });
    expect(buildPatch(assigned, { ...toDraft(assigned), contractorId: '' })).toEqual({
      contractorId: null,
    });

    const refused = describeTaskError(
      new ApiError(422, 'CONTRACTOR_NOT_ASSIGNED', 'server text'),
      'edit',
    );
    expect(refused.description).toContain('active assignment on this project');
  });
});
