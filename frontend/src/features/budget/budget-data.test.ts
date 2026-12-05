import type { ProjectBudgetDto } from '@site/shared';
import { describe, expect, it } from 'vitest';
import {
  categoryBreakdown,
  summarizeBudgets,
  topProjectsBySpend,
  utilizationTone,
} from './budget-data';

function row(code: string, budget: number, byCategory: Partial<ProjectBudgetDto['byCategory']>) {
  const full = { LABOUR: 0, MATERIAL: 0, EQUIPMENT: 0, SUBCONTRACTOR: 0, OTHER: 0, ...byCategory };
  const actual = Object.values(full).reduce((a, b) => a + b, 0);
  return {
    projectId: code,
    projectCode: code,
    projectName: `Project ${code}`,
    budget,
    actual,
    remaining: budget - actual,
    utilization: budget > 0 ? actual / budget : 0,
    overBudget: actual > budget,
    byCategory: full,
  } satisfies ProjectBudgetDto;
}

describe('budget data shaping', () => {
  const rows = [
    row('P1', 1000, { LABOUR: 600, MATERIAL: 500 }),
    row('P2', 5000, { LABOUR: 100 }),
    row('P3', 2000, { SUBCONTRACTOR: 1900 }),
  ];

  it('summarises totals and counts projects over budget', () => {
    expect(summarizeBudgets(rows)).toMatchObject({
      totalBudget: 8000,
      totalSpent: 3100,
      remaining: 4900,
      overBudgetCount: 1,
      usedPercent: 39,
    });
  });

  it('keeps the highest spenders for the chart, biggest first, with category columns', () => {
    const top = topProjectsBySpend(rows, 2);

    expect(top.map((r) => r.code)).toEqual(['P3', 'P1']);
    expect(top[1]).toMatchObject({ LABOUR: 600, MATERIAL: 500, total: 1100 });
  });

  it('splits spending into category shares and flags tone by utilization', () => {
    const slices = categoryBreakdown({ LABOUR: 75, MATERIAL: 25 });

    expect(slices.map((s) => s.share)).toEqual([0.75, 0.25, 0, 0, 0]);
    expect(utilizationTone(rows[0]!)).toBe('danger');
    expect(utilizationTone(rows[2]!)).toBe('warning');
    expect(utilizationTone(rows[1]!)).toBe('brand');
  });
});
