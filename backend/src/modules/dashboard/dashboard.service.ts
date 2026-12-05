import { EXPENSE_CATEGORIES, TASK_STATUSES, levelAtLeast } from '@site/shared';
import type { DashboardDto, DashboardQuery } from '@site/shared';
import type { AuthUser } from '../../common/context';
import type { Clock } from '../../common/ports';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { Project, ProjectRepository } from '../projects/projects.repository';
import type { DashboardQueries } from './dashboard.queries';

/** Charts that list one bar per project show at most this many, so a big organization stays readable. */
export const MAX_CHART_PROJECTS = 12;

const percent = (done: number, total: number) =>
  total === 0 ? 0 : Math.round((done / total) * 100);
const roundMoney = (value: number) => Math.round(value * 100) / 100;

/**
 * Builds the dashboard for one caller. The set of projects is decided first (everything the caller may
 * see, or the single project they asked for) and every number is computed over exactly that set, so a
 * site engineer never sees figures from projects they are not on and an organization never sees another's.
 */
export class DashboardService {
  constructor(
    private readonly queries: DashboardQueries,
    private readonly projects: ProjectRepository,
    private readonly access: ProjectAccess,
    private readonly clock: Clock,
  ) {}

  async get(user: AuthUser, query: DashboardQuery): Promise<DashboardDto> {
    const scope = scopeOf(user);
    const inScope = await this.projectsInScope(user, query.projectId);
    const ids = inScope.map((p) => p.id);
    const canSeeMoney = levelAtLeast(user.permissions.budget, 'VIEW');

    const [taskRows, expenseRows, delayed, pendingRequests, contractors] = await Promise.all([
      this.queries.taskCounts(scope, ids),
      canSeeMoney ? this.queries.expenseSums(scope, ids) : Promise.resolve([]),
      this.queries.delayedMilestones(scope, ids, this.clock.now()),
      this.queries.pendingMaterialRequests(scope, ids),
      this.queries.activeContractors(scope, ids),
    ]);

    const byProject = new Map<string, { done: number; total: number }>();
    const byStatus = new Map<string, number>();
    for (const row of taskRows) {
      const entry = byProject.get(row.projectId) ?? { done: 0, total: 0 };
      entry.total += row.count;
      if (row.status === 'DONE') entry.done += row.count;
      byProject.set(row.projectId, entry);
      byStatus.set(row.status, (byStatus.get(row.status) ?? 0) + row.count);
    }
    const totalTasks = [...byStatus.values()].reduce((a, b) => a + b, 0);
    const doneTasks = byStatus.get('DONE') ?? 0;

    const spendByProject = new Map<string, number>();
    const spendByCategory = new Map<string, number>();
    for (const row of expenseRows) {
      spendByProject.set(row.projectId, (spendByProject.get(row.projectId) ?? 0) + row.amount);
      spendByCategory.set(row.category, (spendByCategory.get(row.category) ?? 0) + row.amount);
    }
    const actual = roundMoney([...spendByProject.values()].reduce((a, b) => a + b, 0));

    return {
      projectId: query.projectId ?? null,
      totals: {
        projects: inScope.length,
        activeSites: inScope.filter((p) => p.status === 'ACTIVE').length,
        contractors,
        pendingTasks: totalTasks - doneTasks,
        delayedMilestones: delayed,
        pendingMaterialRequests: pendingRequests,
        estimatedBudget: canSeeMoney ? inScope.reduce((sum, p) => sum + p.budget, 0) : null,
        actualExpenses: canSeeMoney ? actual : null,
        overallProgress: percent(doneTasks, totalTasks),
      },
      charts: {
        tasksByStatus: TASK_STATUSES.map((status) => ({
          status,
          count: byStatus.get(status) ?? 0,
        })),
        budgetByProject: canSeeMoney
          ? [...inScope]
              .sort((a, b) => b.budget - a.budget)
              .slice(0, MAX_CHART_PROJECTS)
              .map((p) => ({
                ...ref(p),
                budget: p.budget,
                actual: roundMoney(spendByProject.get(p.id) ?? 0),
              }))
          : [],
        expensesByCategory: canSeeMoney
          ? EXPENSE_CATEGORIES.map((category) => ({
              category,
              amount: roundMoney(spendByCategory.get(category) ?? 0),
            }))
          : [],
        progressByProject: [...inScope]
          .sort((a, b) => (byProject.get(b.id)?.total ?? 0) - (byProject.get(a.id)?.total ?? 0))
          .slice(0, MAX_CHART_PROJECTS)
          .map((p) => {
            const t = byProject.get(p.id) ?? { done: 0, total: 0 };
            return {
              ...ref(p),
              progress: percent(t.done, t.total),
              doneTasks: t.done,
              totalTasks: t.total,
            };
          }),
      },
    };
  }

  /** Projects the caller may see, narrowed to one when asked (404 if they may not see that one). */
  private async projectsInScope(user: AuthUser, projectId?: string): Promise<Project[]> {
    const scope = scopeOf(user);
    if (projectId) {
      await this.access.assertCanAccess(user, projectId);
      return [await this.projects.getOrThrow(scope, projectId, 'Project')];
    }
    const accessible = await this.access.accessibleProjectIds(user);
    return this.projects.findMany(scope, accessible === 'ALL' ? {} : { _id: { $in: accessible } });
  }
}

const ref = (p: Project) => ({ projectId: p.id, code: p.code, name: p.name });
