import { describe, expect, it } from 'vitest';
import { SYSTEM_ROLE_PERMISSIONS } from '@site/contracts';
import { can } from './permissions';
import { qk } from './query-keys';

describe('can', () => {
  const engineer = SYSTEM_ROLE_PERMISSIONS.SITE_ENGINEER;

  it('allows levels at or below the granted level', () => {
    expect(can(engineer, 'tasks', 'VIEW')).toBe(true);
    expect(can(engineer, 'tasks', 'EDIT')).toBe(true);
    expect(can(engineer, 'tasks', 'FULL')).toBe(false);
  });

  it('denies modules the role has no access to', () => {
    expect(can(engineer, 'budget', 'VIEW')).toBe(false);
    expect(can(engineer, 'organizations', 'VIEW')).toBe(false);
  });

  it('denies everything without a permission map', () => {
    expect(can(null, 'projects', 'VIEW')).toBe(false);
    expect(can(undefined, 'projects', 'VIEW')).toBe(false);
  });
});

describe('query keys', () => {
  it('nests list and detail keys under the resource key', () => {
    expect(qk.projects.all).toEqual(['projects']);
    expect(qk.projects.list({ page: 2 })).toEqual(['projects', 'list', { page: 2 }]);
    expect(qk.projects.list()).toEqual(['projects', 'list', {}]);
    expect(qk.tasks.detail('abc')).toEqual(['tasks', 'detail', 'abc']);
  });
});
