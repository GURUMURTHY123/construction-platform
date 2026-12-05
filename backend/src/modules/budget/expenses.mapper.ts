import type { ExpenseDto } from '@site/shared';
import type { Expense } from './expenses.repository';

export const toExpenseDto = (e: Expense): ExpenseDto => ({
  id: e.id,
  projectId: e.projectId,
  category: e.category,
  amount: e.amount,
  sourceType: e.sourceType,
  sourceId: e.sourceId,
  description: e.description,
  incurredAt: e.incurredAt.toISOString(),
  createdAt: e.createdAt.toISOString(),
});
