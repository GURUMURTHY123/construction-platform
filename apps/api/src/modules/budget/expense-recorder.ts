import type { ExpenseCategory, ExpenseSource } from '@site/contracts';
import { roundMoney } from '@site/contracts';
import type { TenantScope } from '../../core/tenancy';
import type { ExpenseRepository } from './expenses.repository';

export interface ExpenseInput {
  projectId: string;
  category: ExpenseCategory;
  amount: number;
  sourceType: ExpenseSource;
  sourceId: string | null;
  description: string;
  incurredAt?: Date;
  createdBy: string | null;
}

/**
 * What other modules need from the budget: "record this expense". Posting the same cause twice
 * (a retry, a repeated click) records it once, because (sourceType, sourceId) is unique.
 */
export interface ExpenseRecorder {
  record(scope: TenantScope, input: ExpenseInput): Promise<void>;
}

export class MongoExpenseRecorder implements ExpenseRecorder {
  constructor(private readonly expenses: ExpenseRepository) {}

  async record(scope: TenantScope, input: ExpenseInput): Promise<void> {
    try {
      await this.expenses.insert(scope, {
        ...input,
        amount: roundMoney(input.amount),
        incurredAt: input.incurredAt ?? new Date(),
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return; // already recorded
      throw error;
    }
  }
}
