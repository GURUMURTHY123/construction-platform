import type { MilestoneStatus } from '@site/shared';
import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { MilestoneModel, PhaseModel } from './plan.schema';
import type { MilestoneDoc, PhaseDoc } from './plan.schema';
import { ProjectModel } from './projects.schema';
import type { ProjectDoc } from './projects.schema';

export type Project = ProjectDoc & { id: string };
export type Phase = PhaseDoc & { id: string };
export type Milestone = MilestoneDoc & { id: string };

export class ProjectRepository extends TenantRepository<ProjectDoc> {
  constructor() {
    super(ProjectModel);
  }

  /** IDs only for authorization lookups; avoids loading project descriptions, teams and budgets. */
  async findTeamProjectIds(scope: TenantScope, userId: string): Promise<string[]> {
    const rows = await this.model
      .find(this.scoped(scope, { 'team.userId': userId }))
      .select('_id')
      .lean<{ _id: unknown }[]>();
    return rows.map((row) => String(row._id));
  }
}

export class PhaseRepository extends TenantRepository<PhaseDoc> {
  constructor() {
    super(PhaseModel);
  }

  async maxOrder(scope: { organizationId: string }, projectId: string): Promise<number> {
    const last = await this.model
      .findOne(this.scoped(scope, { projectId }))
      .sort({ order: -1 })
      .select('order')
      .lean<{ order: number } | null>();
    return last?.order ?? 0;
  }
}

export class MilestoneRepository extends TenantRepository<MilestoneDoc> {
  constructor() {
    super(MilestoneModel);
  }

  /**
   * Moves a milestone to a new status only if it is currently in one of the `from` statuses. One atomic
   * operation, so of two simultaneous attempts exactly one succeeds; the loser gets null.
   */
  async transition(
    scope: TenantScope,
    id: string,
    from: MilestoneStatus[],
    patch: Partial<MilestoneDoc>,
  ): Promise<Milestone | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, status: { $in: from } }),
        { $set: patch },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }
}
