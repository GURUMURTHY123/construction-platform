import { describe, expect, it } from 'vitest';
import {
  budgetRows,
  categoryRows,
  categoryTotal,
  isBudgetEmpty,
  isProgressEmpty,
  progressRows,
  statusSlices,
  utilisationPercent,
} from './chart-data';

describe('chart data shaping', () => {
  it('labels, colours and flags the API rows for the charts', () => {
    const { slices, total } = statusSlices([
      { status: 'TODO', count: 3 },
      { status: 'IN_PROGRESS', count: 1 },
      { status: 'REVIEW', count: 0 },
      { status: 'DONE', count: 4 },
    ]);
    expect(total).toBe(8);
    expect(slices.map((s) => [s.label, s.percent])).toEqual([
      ['To do', 38],
      ['In progress', 13],
      ['In review', 0],
      ['Done', 50],
    ]);

    const budget = budgetRows([
      { projectId: 'a', code: 'A-1', name: 'Tower', budget: 1000, actual: 1200 },
      { projectId: 'b', code: 'B-1', name: 'Mall', budget: 0, actual: 0 },
    ]);
    expect(budget.map((r) => [r.overBudget, r.usedPercent])).toEqual([
      [true, 120],
      [false, null],
    ]);
    expect(isBudgetEmpty(budget)).toBe(false);
    expect(isBudgetEmpty([budget[1]!])).toBe(true);
    expect(utilisationPercent(50, 200)).toBe(25);

    const categories = categoryRows([
      { category: 'LABOUR', amount: 500 },
      { category: 'OTHER', amount: 250 },
    ]);
    expect(categories.map((c) => c.label)).toEqual(['Labour', 'Other']);
    expect(categoryTotal(categories)).toBe(750);

    const progress = progressRows([
      { projectId: 'a', code: 'A-1', name: 'Tower', progress: 0, doneTasks: 0, totalTasks: 0 },
    ]);
    expect(isProgressEmpty(progress)).toBe(true);
  });
});
