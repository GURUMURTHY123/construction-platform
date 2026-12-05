import { z } from 'zod';
import { objectIdSchema } from './common';
import type { ExpenseCategory } from './budget';
import type { TaskStatus } from './tasks';

export const dashboardQuerySchema = z.object({ projectId: objectIdSchema.optional() });
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

/** Headline numbers. Money fields are null for roles that may not see budgets. */
export interface DashboardTotals {
  projects: number;
  /** Projects currently in the ACTIVE status. */
  activeSites: number;
  /** Distinct contractors with an active assignment on these projects. */
  contractors: number;
  /** Tasks that are not DONE. */
  pendingTasks: number;
  /** Milestones past their due date that are not COMPLETED. */
  delayedMilestones: number;
  pendingMaterialRequests: number;
  estimatedBudget: number | null;
  actualExpenses: number | null;
  /** Done tasks as a whole percentage of all tasks (0 when there are none). */
  overallProgress: number;
}

export interface ProjectRef {
  projectId: string;
  code: string;
  name: string;
}

export interface DashboardCharts {
  tasksByStatus: Array<{ status: TaskStatus; count: number }>;
  /** Budget against actual spend; empty for roles without budget access. */
  budgetByProject: Array<ProjectRef & { budget: number; actual: number }>;
  /** Spend per category; empty for roles without budget access. */
  expensesByCategory: Array<{ category: ExpenseCategory; amount: number }>;
  progressByProject: Array<
    ProjectRef & { progress: number; doneTasks: number; totalTasks: number }
  >;
}

export interface DashboardDto {
  /** The project the numbers are narrowed to, or null for everything the caller can see. */
  projectId: string | null;
  totals: DashboardTotals;
  charts: DashboardCharts;
}
