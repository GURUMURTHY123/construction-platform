import type { ExpenseCategory } from '@site/shared';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { ExpenseModel } from './expenses.schema';
import type { ExpenseDoc } from './expenses.schema';

export type Expense = ExpenseDoc & { id: string };

export interface CategoryTotal {
  projectId: string;
  category: ExpenseCategory;
  total: number;
}

export class ExpenseRepository extends TenantRepository<ExpenseDoc> {
  constructor() {
    super(ExpenseModel);
  }

  async totalsByProject(scope: TenantScope, projectIds: string[]): Promise<CategoryTotal[]> {
    const rows = await this.aggregate<{
      _id: { projectId: string; category: ExpenseCategory };
      total: number;
    }>(scope, [
      { $match: { projectId: { $in: projectIds } } },
      {
        $group: {
          _id: { projectId: '$projectId', category: '$category' },
          total: { $sum: '$amount' },
        },
      },
    ]);
    return rows.map((row) => ({
      projectId: row._id.projectId,
      category: row._id.category,
      total: row.total,
    }));
  }
}
