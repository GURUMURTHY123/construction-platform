import type {
  CreateMilestoneInput,
  CreatePhaseInput,
  UpdateMilestoneInput,
  UpdatePhaseInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { conflict, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from './project-access';
import type {
  Milestone,
  MilestoneRepository,
  Phase,
  PhaseRepository,
  Project,
  ProjectRepository,
} from './projects.repository';

/** Phases and milestones: the plan a project is divided into. */
export class PlanService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly phases: PhaseRepository,
    private readonly milestones: MilestoneRepository,
    private readonly access: ProjectAccess,
    private readonly bus: EventBus,
  ) {}

  // ------------------------------------------------------------------ phases

  async listPhases(user: AuthUser, projectId: string): Promise<Phase[]> {
    await this.access.assertCanAccess(user, projectId);
    return this.phases.findMany(scopeOf(user), { projectId }, { order: 1 });
  }

  async createPhase(user: AuthUser, projectId: string, input: CreatePhaseInput): Promise<Phase> {
    const project = await this.openProject(user, projectId);
    this.assertInsideProject(
      project,
      input.startDate,
      input.endDate,
      'OUTSIDE_PROJECT_DATES',
      'Phase',
    );
    const scope = scopeOf(user);
    const phase = await this.phases.insert(scope, {
      projectId,
      name: input.name,
      order: (await this.phases.maxOrder(scope, projectId)) + 1,
      startDate: input.startDate,
      endDate: input.endDate,
    });
    await this.announcePlanChange(user, projectId, 'phase', phase.id);
    return phase;
  }

  async updatePhase(user: AuthUser, phaseId: string, input: UpdatePhaseInput): Promise<Phase> {
    const scope = scopeOf(user);
    const phase = await this.phases.getOrThrow(scope, phaseId, 'Phase');
    const project = await this.openProject(user, phase.projectId);
    const startDate = input.startDate ?? phase.startDate;
    const endDate = input.endDate ?? phase.endDate;
    if (endDate < startDate)
      throw unprocessable('INVALID_DATES', 'endDate must be on or after startDate');
    this.assertInsideProject(project, startDate, endDate, 'OUTSIDE_PROJECT_DATES', 'Phase');
    const updated = (await this.phases.updatePlain(scope, phaseId, input))!;
    await this.announcePlanChange(user, phase.projectId, 'phase', phaseId);
    return updated;
  }

  async deletePhase(user: AuthUser, phaseId: string): Promise<void> {
    const scope = scopeOf(user);
    const phase = await this.phases.getOrThrow(scope, phaseId, 'Phase');
    await this.openProject(user, phase.projectId);
    if ((await this.milestones.count(scope, { phaseId })) > 0) {
      throw conflict('PHASE_HAS_MILESTONES', 'Move or delete the milestones in this phase first');
    }
    await this.phases.deleteById(scope, phaseId);
    await this.announcePlanChange(user, phase.projectId, 'phase', phaseId);
  }

  // -------------------------------------------------------------- milestones

  async listMilestones(
    user: AuthUser,
    projectId: string,
    filter: { status?: string; phaseId?: string } = {},
  ): Promise<Milestone[]> {
    await this.access.assertCanAccess(user, projectId);
    const where: Record<string, unknown> = { projectId };
    if (filter.status) where.status = filter.status;
    if (filter.phaseId) where.phaseId = filter.phaseId;
    return this.milestones.findMany(scopeOf(user), where, { dueDate: 1 });
  }

  async createMilestone(
    user: AuthUser,
    projectId: string,
    input: CreateMilestoneInput,
  ): Promise<Milestone> {
    const project = await this.openProject(user, projectId);
    await this.assertPhaseInProject(user, input.phaseId, projectId);
    this.assertInsideProject(
      project,
      input.dueDate,
      input.dueDate,
      'MILESTONE_OUTSIDE_PROJECT',
      'Milestone',
    );
    const milestone = await this.milestones.insert(scopeOf(user), {
      projectId,
      phaseId: input.phaseId,
      name: input.name,
      dueDate: input.dueDate,
      status: 'PENDING',
      completedAt: null,
      approvalId: null,
    });
    await this.announceMilestone(user, milestone);
    return milestone;
  }

  async updateMilestone(
    user: AuthUser,
    id: string,
    input: UpdateMilestoneInput,
  ): Promise<Milestone> {
    const scope = scopeOf(user);
    const milestone = await this.milestones.getOrThrow(scope, id, 'Milestone');
    const project = await this.openProject(user, milestone.projectId);
    if (milestone.status !== 'PENDING') {
      throw unprocessable('MILESTONE_LOCKED', 'Only pending milestones can be edited');
    }
    if (input.phaseId) await this.assertPhaseInProject(user, input.phaseId, milestone.projectId);
    const dueDate = input.dueDate ?? milestone.dueDate;
    this.assertInsideProject(project, dueDate, dueDate, 'MILESTONE_OUTSIDE_PROJECT', 'Milestone');
    const updated = (await this.milestones.updatePlain(scope, id, input))!;
    await this.announceMilestone(user, updated);
    return updated;
  }

  async deleteMilestone(user: AuthUser, id: string): Promise<void> {
    const scope = scopeOf(user);
    const milestone = await this.milestones.getOrThrow(scope, id, 'Milestone');
    await this.openProject(user, milestone.projectId);
    if (milestone.status !== 'PENDING') {
      throw unprocessable('MILESTONE_LOCKED', 'Only pending milestones can be deleted');
    }
    await this.milestones.deleteById(scope, id);
    await this.announceMilestone(user, milestone);
  }

  // ----------------------------------------------------------------- helpers

  /** The project must be visible to the caller and still open for planning changes. */
  private async openProject(user: AuthUser, projectId: string): Promise<Project> {
    await this.access.assertCanAccess(user, projectId);
    const project = await this.projects.getOrThrow(scopeOf(user), projectId, 'Project');
    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      throw unprocessable(
        'PROJECT_CLOSED',
        `A ${project.status.toLowerCase()} project cannot be planned`,
      );
    }
    return project;
  }

  private async assertPhaseInProject(user: AuthUser, phaseId: string, projectId: string) {
    const phase = await this.phases.findById(scopeOf(user), phaseId);
    if (!phase || phase.projectId !== projectId) {
      throw unprocessable('PHASE_NOT_IN_PROJECT', 'That phase does not belong to this project');
    }
  }

  private assertInsideProject(project: Project, from: Date, to: Date, code: string, what: string) {
    if (from < project.startDate || to > project.expectedEndDate) {
      throw unprocessable(code, `${what} dates must fall within the project dates`, {
        projectStart: project.startDate,
        projectEnd: project.expectedEndDate,
      });
    }
  }

  private announceMilestone(user: AuthUser, milestone: Milestone) {
    return this.bus.publish({
      type: 'milestone.updated',
      organizationId: milestone.organizationId,
      actorId: user.id,
      projectId: milestone.projectId,
      payload: {
        id: milestone.id,
        name: milestone.name,
        status: milestone.status,
        dueDate: milestone.dueDate,
      },
    });
  }

  private announcePlanChange(user: AuthUser, projectId: string, section: string, itemId: string) {
    return this.bus.publish({
      type: 'project.updated',
      organizationId: user.organizationId!,
      actorId: user.id,
      projectId,
      payload: { id: projectId, section, itemId },
    });
  }
}
