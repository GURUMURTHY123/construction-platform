import { EXPENSE_CATEGORIES, roundMoney } from '@site/shared';
import type {
  CreateExpenseInput,
  ExpenseCategory,
  ListExpensesQuery,
  ProjectBudgetDto,
  BudgetSummaryDto,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import { toPage } from '../../common/pagination';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { Project, ProjectRepository } from '../projects/projects.repository';
import type { CategoryTotal, Expense, ExpenseRepository } from './expenses.repository';

export interface BudgetQuery {
  overBudget?: boolean;
  projectId?: string;
}

/**
 * Budget against actual spending. Spending comes from expenses, which are written when materials are issued
 * and when contractor invoices are paid (or entered by hand). A project is over budget when its actual
 * spending exceeds its budget.
 */
export class BudgetService {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly projects: ProjectRepository,
    private readonly access: ProjectAccess,
    private readonly bus: EventBus,
  ) {}

  /**
   * One row per project the caller can see. Totals are computed in the database in a single aggregation;
   * filtering to "over budget" and paging happen afterwards on the (small) list of projects.
   */
  async overview(
    user: AuthUser,
    query: BudgetQuery,
    page: PageRequest,
  ): Promise<Page<ProjectBudgetDto>> {
    const rows = await this.rowsFor(user, query.projectId);
    const filtered = query.overBudget ? rows.filter((row) => row.overBudget) : rows;
    const sorted = [...filtered].sort(
      (a, b) => b.utilization - a.utilization || a.projectCode.localeCompare(b.projectCode),
    );
    const start = (page.page - 1) * page.limit;
    return toPage(sorted.slice(start, start + page.limit), sorted.length, page);
  }

  async forProject(user: AuthUser, projectId: string): Promise<ProjectBudgetDto> {
    await this.access.assertCanAccess(user, projectId);
    const [row] = await this.rowsFor(user, projectId);
    return row!;
  }

  listExpenses(
    user: AuthUser,
    query: ListExpensesQuery,
    page: PageRequest,
  ): Promise<Page<Expense>> {
    return this.accessibleExpenses(user, query, page);
  }

  /** A manually entered expense (labour, equipment, other). Material and invoice costs arrive on their own. */
  async createExpense(user: AuthUser, input: CreateExpenseInput): Promise<Expense> {
    const scope = scopeOf(user);
    await this.access.assertCanAccess(user, input.projectId);
    const project = await this.projects.getOrThrow(scope, input.projectId, 'Project');
    if (project.status === 'CANCELLED') {
      throw unprocessable('PROJECT_CLOSED', 'Expenses cannot be added to a cancelled project');
    }
    const created = await this.expenses.insert(scope, {
      projectId: input.projectId,
      category: input.category,
      amount: roundMoney(input.amount),
      sourceType: 'MANUAL',
      sourceId: null, // manual entries have no cause to de-duplicate on
      description: input.description,
      incurredAt: input.incurredAt ?? new Date(),
      createdBy: user.id,
    });
    await this.bus.publish({
      type: 'project.updated',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: input.projectId,
      payload: { id: input.projectId, section: 'budget' },
    });
    return created;
  }

  async summary(user: AuthUser): Promise<BudgetSummaryDto> {
    const rows = await this.rowsFor(user);
    const totalBudget = roundMoney(rows.reduce((sum, row) => sum + row.budget, 0));
    const totalSpent = roundMoney(rows.reduce((sum, row) => sum + row.actual, 0));
    return {
      totalBudget,
      totalSpent,
      remaining: roundMoney(totalBudget - totalSpent),
      usedPercent: totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 10_000) / 100 : 0,
      overBudgetCount: rows.filter((row) => row.overBudget).length,
      projectCount: rows.length,
    };
  }

  // ----------------------------------------------------------------- helpers

  private async accessibleExpenses(user: AuthUser, query: ListExpensesQuery, page: PageRequest) {
    const conditions: object[] = [];
    const ids = await this.access.accessibleProjectIds(user);
    if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    }
    if (query.category) conditions.push({ category: query.category });
    if (query.from || query.to) {
      conditions.push({
        incurredAt: {
          ...(query.from ? { $gte: query.from } : {}),
          ...(query.to ? { $lte: query.to } : {}),
        },
      });
    }
    return this.expenses.page(scopeOf(user), conditions.length ? { $and: conditions } : {}, page);
  }

  private async rowsFor(user: AuthUser, onlyProjectId?: string): Promise<ProjectBudgetDto[]> {
    const scope = scopeOf(user);
    const ids = await this.access.accessibleProjectIds(user);
    const filter: Record<string, unknown> = {};
    if (ids !== 'ALL') filter._id = { $in: ids };
    if (onlyProjectId) filter._id = onlyProjectId;
    const projects = await this.projects.findMany(scope, filter);

    const totals = await this.expenses.totalsByProject(
      scope,
      projects.map((p) => p.id),
    );
    return projects.map((project) => this.toRow(project, totals));
  }

  private toRow(project: Project, totals: CategoryTotal[]): ProjectBudgetDto {
    const byCategory = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, 0])) as Record<
      ExpenseCategory,
      number
    >;
    for (const row of totals.filter((t) => t.projectId === project.id)) {
      byCategory[row.category] = roundMoney(row.total);
    }
    const actual = roundMoney(Object.values(byCategory).reduce((sum, value) => sum + value, 0));
    return {
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      budget: project.budget,
      actual,
      remaining: roundMoney(project.budget - actual),
      utilization: project.budget > 0 ? Math.round((actual / project.budget) * 10_000) / 10_000 : 0,
      overBudget: actual > project.budget,
      byCategory,
    };
  }
}
