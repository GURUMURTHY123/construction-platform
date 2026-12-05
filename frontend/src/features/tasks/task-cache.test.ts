import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { TaskDto } from '@site/shared';
import { qk } from '@/lib/query-keys';
import { applyOptimisticMove, planMove } from './board-logic';
import { restoreSnapshot, snapshotProjectLists, updateProjectLists } from './task-cache';
import { makeTask, PROJECT_ID } from './test-fixtures';

const fullKey = qk.tasks.list({ projectId: PROJECT_ID, q: '' });
const searchKey = qk.tasks.list({ projectId: PROJECT_ID, q: 'slab' });
const mineKey = qk.tasks.list({ scope: 'mine', status: '', overdue: false });

function setup() {
  const queryClient = new QueryClient();
  const a = makeTask({ id: 'a', title: 'Pour slab', position: 1024 });
  const b = makeTask({ id: 'b', title: 'Fix rebar', position: 2048 });
  queryClient.setQueryData<TaskDto[]>(fullKey, [a, b]);
  queryClient.setQueryData<TaskDto[]>(searchKey, [a]);
  queryClient.setQueryData<TaskDto[]>(mineKey, [a]);
  return { queryClient, a, b };
}

describe('task cache helpers', () => {
  it('rolls back to the snapshot after an optimistic move', () => {
    const { queryClient } = setup();
    const before = queryClient.getQueryData<TaskDto[]>(fullKey)!;
    const snapshot = snapshotProjectLists(queryClient, PROJECT_ID);

    const plan = planMove(before, 'a', 'DONE')!;
    updateProjectLists(queryClient, PROJECT_ID, (tasks) => applyOptimisticMove(tasks, plan));
    expect(queryClient.getQueryData<TaskDto[]>(fullKey)?.find((t) => t.id === 'a')?.status).toBe(
      'DONE',
    );

    restoreSnapshot(queryClient, snapshot);
    expect(queryClient.getQueryData<TaskDto[]>(fullKey)).toEqual(before);
  });
});
