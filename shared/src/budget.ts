import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, roundMoney } from './common';

export const EXPENSE_CATEGORIES = [
  'LABOUR',
  'MATERIAL',
  'EQUIPMENT',
  'SUBCONTRACTOR',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_SOURCES = ['MANUAL', 'MATERIAL_REQUEST', 'CONTRACTOR_INVOICE'] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

export const createExpenseSchema = z
  .object({
    projectId: objectIdSchema,
    category: z.enum(['LABOUR', 'EQUIPMENT', 'OTHER']),
    amount: z.number().positive().max(1_000_000_000).transform(roundMoney),
    description: z.string().trim().min(3).max(200),
    incurredAt: z.coerce.date().optional(),
  })
  .strict();
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const listExpensesQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type ListExpensesQuery = z.infer<typeof listExpensesQuerySchema>;

export interface ExpenseDto {
  id: string;
  projectId: string;
  category: ExpenseCategory;
  amount: number;
  sourceType: ExpenseSource;
  sourceId: string | null;
  description: string;
  incurredAt: string;
  createdAt: string;
}

export interface ProjectBudgetDto {
  projectId: string;
  projectCode: string;
  projectName: string;
  budget: number;
  actual: number;
  remaining: number;
  /** actual / budget as a fraction (0.5 = half spent); 0 when the budget is 0. */
  utilization: number;
  overBudget: boolean;
  byCategory: Record<ExpenseCategory, number>;
}

export interface BudgetSummaryDto {
  totalBudget: number;
  totalSpent: number;
  remaining: number;
  usedPercent: number;
  overBudgetCount: number;
  projectCount: number;
}
