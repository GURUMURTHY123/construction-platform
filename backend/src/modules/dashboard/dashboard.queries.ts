import type { ExpenseCategory, TaskStatus } from '@site/shared';
import type { TenantScope } from '../../common/tenancy';
import type { ExpenseRepository } from '../budget/expenses.repository';
import type { AssignmentRepository } from '../contractors/contractors.repository';
import type { MaterialRequestRepository } from '../material-requests/material-requests.repository';
import type { MilestoneRepository } from '../projects/projects.repository';
import type { TaskRepository } from '../tasks/tasks.repository';

/** The projects a figure is computed over. An empty list matches nothing, never "everything". */
export type ProjectIds = string[];

const inProjects = (ids: ProjectIds) => ({ projectId: { $in: ids } });

export interface TaskCount {
  projectId: string;
  status: TaskStatus;
  count: number;
}
export interface ExpenseSum {
  projectId: string;
  category: ExpenseCategory;
  amount: number;
}

/**
 * The database side of the dashboard: one grouped aggregation per collection, so the work happens in
 * MongoDB and only small summaries travel to the API. Every query is already limited to one organization
 * (by the repository) and to the given projects.
 */
export class DashboardQueries {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly milestones: MilestoneRepository,
    private readonly expenses: ExpenseRepository,
    private readonly requests: MaterialRequestRepository,
    private readonly assignments: AssignmentRepository,
  ) {}

  async taskCounts(scope: TenantScope, ids: ProjectIds): Promise<TaskCount[]> {
    const rows = await this.tasks.aggregate<{
      _id: { projectId: string; status: TaskStatus };
      count: number;
    }>(scope, [
      { $match: inProjects(ids) },
      { $group: { _id: { projectId: '$projectId', status: '$status' }, count: { $sum: 1 } } },
    ]);
    return rows.map((r) => ({ projectId: r._id.projectId, status: r._id.status, count: r.count }));
  }

  async expenseSums(scope: TenantScope, ids: ProjectIds): Promise<ExpenseSum[]> {
    const rows = await this.expenses.aggregate<{
      _id: { projectId: string; category: ExpenseCategory };
      amount: number;
    }>(scope, [
      { $match: inProjects(ids) },
      {
        $group: {
          _id: { projectId: '$projectId', category: '$category' },
          amount: { $sum: '$amount' },
        },
      },
    ]);
    return rows.map((r) => ({
      projectId: r._id.projectId,
      category: r._id.category,
      amount: r.amount,
    }));
  }

  /** Milestones whose due date has passed and which are not completed. */
  delayedMilestones(scope: TenantScope, ids: ProjectIds, now: Date): Promise<number> {
    return this.milestones.count(scope, {
      ...inProjects(ids),
      status: { $ne: 'COMPLETED' },
      dueDate: { $lt: now },
    });
  }

  pendingMaterialRequests(scope: TenantScope, ids: ProjectIds): Promise<number> {
    return this.requests.count(scope, { ...inProjects(ids), status: 'PENDING' });
  }

  async activeContractors(scope: TenantScope, ids: ProjectIds): Promise<number> {
    const rows = await this.assignments.aggregate<{ n: number }>(scope, [
      { $match: { ...inProjects(ids), status: 'ACTIVE' } },
      { $group: { _id: '$contractorId' } },
      { $count: 'n' },
    ]);
    return rows[0]?.n ?? 0;
  }
}
