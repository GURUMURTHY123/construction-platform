import type { TenantScope } from '../../common/tenancy';
import type { ProjectRepository } from '../projects/projects.repository';
import type { UserRepository } from '../users/users.repository';

interface PendingApproval {
  projectId: string | null;
  currentStage: number;
  stages: Array<{ approverRoles: string[] }>;
  requestedBy: string;
}

/**
 * Who can decide the approval's current stage right now? Active people with a listed role (plus the
 * organization admins), who are on the project team unless they are admins, never the requester.
 * Used to tell the right people that something is waiting for them.
 */
export class ApproverResolver {
  constructor(
    private readonly users: UserRepository,
    private readonly projects: ProjectRepository,
  ) {}

  async eligibleUserIds(scope: TenantScope, approval: PendingApproval): Promise<string[]> {
    const stage = approval.stages[approval.currentStage];
    if (!stage) return [];
    const roles = [...new Set([...stage.approverRoles, 'ORG_ADMIN'])];
    const candidates = await this.users.findMany(scope, {
      isActive: true,
      roleKey: { $in: roles },
    });

    const project = approval.projectId
      ? await this.projects.findById(scope, approval.projectId)
      : null;
    const team = new Set(project?.team.map((member) => member.userId) ?? []);

    return candidates
      .filter((user) => user.id !== approval.requestedBy)
      .filter((user) => user.roleKey === 'ORG_ADMIN' || !approval.projectId || team.has(user.id))
      .map((user) => user.id);
  }
}
