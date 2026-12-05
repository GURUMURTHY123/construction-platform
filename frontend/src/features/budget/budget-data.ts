import type { ExpenseCategory, ExpenseSource, ProjectBudgetDto } from '@site/shared';
import type { Tone } from '@/components/ui';

// Plain functions with no React in them, so the numbers behind the screen are easy to test.

export const CATEGORY_ORDER: readonly ExpenseCategory[] = [
  'LABOUR',
  'MATERIAL',
  'EQUIPMENT',
  'SUBCONTRACTOR',
  'OTHER',
];

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  LABOUR: 'Labour',
  MATERIAL: 'Material',
  EQUIPMENT: 'Equipment',
  SUBCONTRACTOR: 'Subcontractor',
  OTHER: 'Other',
};

/** Category -> CSS variable (defined in chart-theme.css for light and dark). */
export const CATEGORY_COLOR: Record<ExpenseCategory, string> = {
  LABOUR: 'var(--chart-1)',
  MATERIAL: 'var(--chart-2)',
  EQUIPMENT: 'var(--chart-3)',
  SUBCONTRACTOR: 'var(--chart-4)',
  OTHER: 'var(--chart-5)',
};

export const SOURCE_LABEL: Record<ExpenseSource, string> = {
  MANUAL: 'Manual',
  MATERIAL_REQUEST: 'Material request',
  CONTRACTOR_INVOICE: 'Contractor invoice',
};

export interface BudgetSummary {
  totalBudget: number;
  totalSpent: number;
  remaining: number;
  overBudgetCount: number;
  projectCount: number;
  /** Share of the combined budget that is spent, as a whole percent. */
  usedPercent: number;
}

export function summarizeBudgets(rows: readonly ProjectBudgetDto[]): BudgetSummary {
  const totalBudget = sum(rows.map((row) => row.budget));
  const totalSpent = sum(rows.map((row) => row.actual));
  return {
    totalBudget,
    totalSpent,
    remaining: round2(totalBudget - totalSpent),
    overBudgetCount: rows.filter((row) => row.overBudget).length,
    projectCount: rows.length,
    usedPercent: totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0,
  };
}

/** Whole percent of the budget used; may exceed 100 for an over-budget project. */
export function utilizationPercent(row: Pick<ProjectBudgetDto, 'utilization'>): number {
  return Math.round(row.utilization * 100);
}

/** Red once over budget, amber when nearly out, otherwise the normal brand colour. */
export function utilizationTone(row: Pick<ProjectBudgetDto, 'utilization' | 'overBudget'>): Tone {
  if (row.overBudget) return 'danger';
  return row.utilization >= 0.85 ? 'warning' : 'brand';
}

export interface CategoryChartRow {
  projectId: string;
  /** Short label used on the chart axis. */
  code: string;
  name: string;
  total: number;
  LABOUR: number;
  MATERIAL: number;
  EQUIPMENT: number;
  SUBCONTRACTOR: number;
  OTHER: number;
}

/** The `limit` projects with the most spending, biggest first, shaped for a stacked bar chart. */
export function topProjectsBySpend(
  rows: readonly ProjectBudgetDto[],
  limit = 8,
): CategoryChartRow[] {
  return [...rows]
    .sort((a, b) => b.actual - a.actual || a.projectCode.localeCompare(b.projectCode))
    .slice(0, limit)
    .map((row) => ({
      projectId: row.projectId,
      code: row.projectCode,
      name: row.projectName,
      total: row.actual,
      LABOUR: row.byCategory.LABOUR ?? 0,
      MATERIAL: row.byCategory.MATERIAL ?? 0,
      EQUIPMENT: row.byCategory.EQUIPMENT ?? 0,
      SUBCONTRACTOR: row.byCategory.SUBCONTRACTOR ?? 0,
      OTHER: row.byCategory.OTHER ?? 0,
    }));
}

export interface CategorySlice {
  category: ExpenseCategory;
  label: string;
  amount: number;
  /** Fraction of the total (0 to 1). */
  share: number;
}

/** One entry per category, in the fixed chart order, with each one's share of total spending. */
export function categoryBreakdown(
  byCategory: Partial<Record<ExpenseCategory, number>>,
): CategorySlice[] {
  const total = sum(CATEGORY_ORDER.map((category) => byCategory[category] ?? 0));
  return CATEGORY_ORDER.map((category) => {
    const amount = byCategory[category] ?? 0;
    return {
      category,
      label: CATEGORY_LABEL[category],
      amount,
      share: total > 0 ? amount / total : 0,
    };
  });
}

function sum(values: readonly number[]): number {
  return round2(values.reduce((total, value) => total + value, 0));
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
