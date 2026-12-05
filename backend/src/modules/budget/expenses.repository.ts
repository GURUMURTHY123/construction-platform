import { TenantRepository } from '../../common/tenant-repository';
import { ExpenseModel } from './expenses.schema';
import type { ExpenseDoc } from './expenses.schema';

export type Expense = ExpenseDoc & { id: string };

export class ExpenseRepository extends TenantRepository<ExpenseDoc> {
  constructor() {
    super(ExpenseModel);
  }
}
