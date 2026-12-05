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
}
