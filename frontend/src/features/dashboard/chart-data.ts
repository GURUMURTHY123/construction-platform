import type { DashboardCharts, ExpenseCategory, TaskStatus } from '@site/shared';
import { TASK_STATUS_LABELS } from '@/lib/task-labels';

// Plain functions with no React in them: they turn the API payload into the rows each chart draws,
// so the numbers behind the screen are easy to test.

/** Task status -> CSS variable (defined in chart-theme.css, same hues as the board columns). */
export const STATUS_COLOR: Record<TaskStatus, string> = {
  TODO: 'var(--dash-status-todo)',
  IN_PROGRESS: 'var(--dash-status-progress)',
  REVIEW: 'var(--dash-status-review)',
  DONE: 'var(--dash-status-done)',
};

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  LABOUR: 'Labour',
  MATERIAL: 'Material',
  EQUIPMENT: 'Equipment',
  SUBCONTRACTOR: 'Subcontractor',
  OTHER: 'Other',
};

export const CATEGORY_COLOR: Record<ExpenseCategory, string> = {
  LABOUR: 'var(--dash-cat-1)',
  MATERIAL: 'var(--dash-cat-2)',
  EQUIPMENT: 'var(--dash-cat-3)',
  SUBCONTRACTOR: 'var(--dash-cat-4)',
  OTHER: 'var(--dash-cat-5)',
};

export const BUDGET_COLOR = 'var(--dash-budget)';
export const ACTUAL_COLOR = 'var(--dash-actual)';
export const OVER_BUDGET_COLOR = 'var(--dash-over)';
export const PROGRESS_COLOR = 'var(--dash-progress)';

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Share of the budget that is spent, as a whole percent. Null when there is no budget to compare to. */
export function utilisationPercent(actual: number, budget: number): number | null {
  return budget > 0 ? Math.round((actual / budget) * 100) : null;
}

// ---- tasks by status

export interface StatusSlice {
  status: TaskStatus;
  label: string;
  count: number;
  /** Whole percent of all tasks. */
  percent: number;
  color: string;
}

export function statusSlices(rows: DashboardCharts['tasksByStatus']): {
  slices: StatusSlice[];
  total: number;
} {
  const total = sum(rows.map((row) => row.count));
  const slices = rows.map((row) => ({
    status: row.status,
    label: TASK_STATUS_LABELS[row.status],
    count: row.count,
    percent: total === 0 ? 0 : Math.round((row.count / total) * 100),
    color: STATUS_COLOR[row.status],
  }));
  return { slices, total };
}

// ---- budget against actual

export interface BudgetRow {
  projectId: string;
  code: string;
  name: string;
  budget: number;
  actual: number;
  overBudget: boolean;
  usedPercent: number | null;
}

export function budgetRows(rows: DashboardCharts['budgetByProject']): BudgetRow[] {
  return rows.map((row) => ({
    projectId: row.projectId,
    code: row.code,
    name: row.name,
    budget: row.budget,
    actual: row.actual,
    overBudget: row.actual > row.budget,
    usedPercent: utilisationPercent(row.actual, row.budget),
  }));
}

/** True when there is nothing to draw: no projects, or every budget and spend figure is zero. */
export function isBudgetEmpty(rows: readonly BudgetRow[]): boolean {
  return rows.every((row) => row.budget === 0 && row.actual === 0);
}

// ---- expenses by category

export interface CategoryRow {
  category: ExpenseCategory;
  label: string;
  amount: number;
  color: string;
}

export function categoryRows(rows: DashboardCharts['expensesByCategory']): CategoryRow[] {
  return rows.map((row) => ({
    category: row.category,
    label: CATEGORY_LABEL[row.category],
    amount: row.amount,
    color: CATEGORY_COLOR[row.category],
  }));
}

export const categoryTotal = (rows: readonly CategoryRow[]) => sum(rows.map((row) => row.amount));

// ---- progress by project

export interface ProgressRow {
  projectId: string;
  code: string;
  name: string;
  progress: number;
  doneTasks: number;
  totalTasks: number;
}

export function progressRows(rows: DashboardCharts['progressByProject']): ProgressRow[] {
  return rows.map((row) => ({ ...row }));
}

/** Without any tasks every project would read 0%, which says nothing, so show the empty state. */
export const isProgressEmpty = (rows: readonly ProgressRow[]) =>
  rows.every((row) => row.totalTasks === 0);

/** Height of a horizontal bar chart: a fixed slice per row plus room for the axis. */
export function chartHeight(rowCount: number, rowHeight: number): number {
  return Math.max(160, rowCount * rowHeight + 40);
}
