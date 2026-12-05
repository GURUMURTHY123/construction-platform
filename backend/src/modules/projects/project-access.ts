import type { AuthUser } from '../../common/context';
import { notFound } from '../../common/errors';
import { scopeOf } from '../../common/tenancy';
import type { TenantScope } from '../../common/tenancy';
import type { ProjectRepository } from './projects.repository';

/**
 * "Which projects may this caller see?" asked in one place, so tasks, documents, budgets, approvals and
 * the dashboard all agree. Failing the check answers 404 (never 403) so project ids cannot be probed.
 */
export interface ProjectAccess {
  accessibleProjectIds(user: AuthUser): Promise<string[] | 'ALL'>;
  assertCanAccess(user: AuthUser, projectId: string): Promise<void>;
}

/** Implemented by the contractors module: the projects a contractor is assigned to. */
export interface ContractorAssignmentLookup {
  projectIdsForContractor(scope: TenantScope, contractorId: string): Promise<string[]>;
  isAssigned(scope: TenantScope, contractorId: string, projectId: string): Promise<boolean>;
}

export class DbProjectAccess implements ProjectAccess {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly assignments: ContractorAssignmentLookup,
  ) {}

  async accessibleProjectIds(user: AuthUser): Promise<string[] | 'ALL'> {
    const scope = scopeOf(user);
    if (user.roleKey === 'ORG_ADMIN') return 'ALL';
    if (user.contractorId)
      return this.assignments.projectIdsForContractor(scope, user.contractorId);
    if (user.roleKey === 'CONTRACTOR') return [];
    const rows = await this.projects.findMany(scope, { 'team.userId': user.id });
    return rows.map((p) => p.id);
  }

  async assertCanAccess(user: AuthUser, projectId: string): Promise<void> {
    const scope = scopeOf(user);
    const ids = await this.accessibleProjectIds(user);
    if (ids !== 'ALL') {
      if (!ids.includes(projectId)) throw notFound('Project');
      return;
    }
    if (!(await this.projects.findById(scope, projectId))) throw notFound('Project');
  }
}

/** Used until the contractors module is wired in: nobody is assigned to anything. */
export class NoAssignments implements ContractorAssignmentLookup {
  async projectIdsForContractor(): Promise<string[]> {
    return [];
  }

  async isAssigned(): Promise<boolean> {
    return false;
  }
}
