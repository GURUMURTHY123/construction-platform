import { describe, expect, it } from 'vitest';
import type { TaskDto } from '@site/shared';
import { applyOptimisticMove, groupByStatus, mergeTask, planMove, toMoveBody } from './board-logic';
import { makeTask } from './test-fixtures';

/**
 * A small board used by the drop tests:
 *   TODO:        a(1024) b(2048) c(3072)
 *   IN_PROGRESS: d(1024) e(2048)
 *   DONE:        f(1024)
 */
function board(): TaskDto[] {
  return [
    makeTask({ id: 'a', status: 'TODO', position: 1024, version: 3 }),
    makeTask({ id: 'b', status: 'TODO', position: 2048 }),
    makeTask({ id: 'c', status: 'TODO', position: 3072 }),
    makeTask({ id: 'd', status: 'IN_PROGRESS', position: 1024 }),
    makeTask({ id: 'e', status: 'IN_PROGRESS', position: 2048 }),
    makeTask({ id: 'f', status: 'DONE', position: 1024 }),
  ];
}

describe('planMove', () => {
  it('reorders inside a column using the neighbours around the drop position', () => {
    expect(planMove(board(), 'a', 'c')).toMatchObject({
      status: 'TODO',
      prevId: 'c',
      nextId: undefined,
      version: 3,
    });
    expect(planMove(board(), 'c', 'a')).toMatchObject({ prevId: undefined, nextId: 'a' });
    expect(planMove(board(), 'a', 'b')).toMatchObject({ prevId: 'b', nextId: 'c' });
    expect(planMove(board(), 'c', 'TODO')).toBeNull();
  });

  it('computes neighbours in another column and omits them for an empty column', () => {
    expect(planMove(board(), 'a', 'e')).toMatchObject({
      status: 'IN_PROGRESS',
      prevId: 'd',
      nextId: 'e',
    });
    expect(planMove(board(), 'a', 'e', true)).toMatchObject({ prevId: 'e', nextId: undefined });
    const empty = planMove(board(), 'a', 'REVIEW')!;
    expect(toMoveBody(empty)).toEqual({ version: 3, status: 'REVIEW' });
  });
});

describe('optimistic moves and merging', () => {
  it('moves the card optimistically without mutating the snapshot, and lifts dependants locks', () => {
    const tasks = [
      makeTask({ id: 'pre', status: 'REVIEW', position: 1024 }),
      makeTask({ id: 'post', status: 'TODO', dependsOn: ['pre'], blockedBy: ['pre'] }),
    ];
    const next = applyOptimisticMove(tasks, planMove(tasks, 'pre', 'DONE')!);
    expect(next.find((t) => t.id === 'pre')?.status).toBe('DONE');
    expect(next.find((t) => t.id === 'post')?.blockedBy).toEqual([]);
    expect(tasks[0]?.status).toBe('REVIEW');
  });

  it('merges realtime tasks by id, ignores older copies and only inserts when asked', () => {
    const tasks = board();
    const newer = { ...tasks[0]!, position: 2500, version: 4 };
    expect(groupByStatus(mergeTask(tasks, newer, { insert: false })).TODO.map((t) => t.id)).toEqual(
      ['b', 'a', 'c'],
    );
    expect(mergeTask(tasks, { ...tasks[0]!, version: 1 }, { insert: true })).toBe(tasks);
    const created = makeTask({ id: 'new', position: 9999 });
    expect(mergeTask(tasks, created, { insert: false })).toBe(tasks);
    expect(mergeTask(tasks, created, { insert: true })).toHaveLength(tasks.length + 1);
  });
});
