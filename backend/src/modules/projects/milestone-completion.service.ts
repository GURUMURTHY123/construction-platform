import type { AuthUser } from '../../common/context';
import { conflict, forbidden, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import { scopeOf } from '../../common/tenancy';
import type { ApprovalEngine } from '../approvals/approval-engine';
import type { TaskRepository } from '../tasks/tasks.repository';
import type { ProjectAccess } from './project-access';
import type { Milestone, MilestoneRepository } from './projects.repository';

/**
 * Asking for a milestone to be marked complete. The team cannot simply flip the status: every task linked
 * to the milestone must be done, and then someone with approval rights has to agree.
 */
export class MilestoneCompletionService {
  constructor(
    private readonly milestones: MilestoneRepository,
    private readonly tasks: TaskRepository,
    private readonly approvals: ApprovalEngine,
    private readonly access: ProjectAccess,
    private readonly bus: EventBus,
  ) {}

  async requestCompletion(user: AuthUser, milestoneId: string): Promise<Milestone> {
    if (user.contractorId || user.roleKey === 'CONTRACTOR') {
      throw forbidden('Contractors cannot request milestone completion');
    }
    const scope = scopeOf(user);
    const milestone = await this.milestones.getOrThrow(scope, milestoneId, 'Milestone');
    await this.access.assertCanAccess(user, milestone.projectId);
    if (milestone.status !== 'PENDING') {
      throw conflict(
        'MILESTONE_NOT_PENDING',
        `This milestone is already ${milestone.status.replace(/_/g, ' ').toLowerCase()}`,
      );
    }

    const unfinished = await this.tasks.count(scope, {
      milestoneId,
      status: { $ne: 'DONE' },
    });
    if (unfinished > 0) {
      throw unprocessable('TASKS_INCOMPLETE', 'Finish every task linked to this milestone first', {
        unfinishedTasks: unfinished,
      });
    }

    // Claim the milestone first: of two simultaneous requests only one gets past this step.
    const claimed = await this.milestones.transition(scope, milestoneId, ['PENDING'], {
      status: 'READY_FOR_REVIEW',
    });
    if (!claimed) {
      throw conflict('MILESTONE_NOT_PENDING', 'This milestone was just sent for review');
    }

    try {
      const approval = await this.approvals.open(scope, {
        type: 'MILESTONE_COMPLETION',
        subjectId: milestoneId,
        projectId: milestone.projectId,
        title: `Milestone "${milestone.name}" is ready to be signed off`,
        requestedBy: { id: user.id, name: user.name },
      });
      const linked = await this.milestones.updatePlain(scope, milestoneId, {
        approvalId: approval.id,
      });
      await this.announce(user.id, linked ?? claimed);
      return linked ?? claimed;
    } catch (error) {
      await this.milestones.transition(scope, milestoneId, ['READY_FOR_REVIEW'], {
        status: 'PENDING',
        approvalId: null,
      });
      throw error;
    }
  }

  /** The requester (or an organization admin) takes the request back; the milestone returns to PENDING. */
  async withdrawCompletion(user: AuthUser, milestoneId: string): Promise<Milestone> {
    const scope = scopeOf(user);
    const milestone = await this.milestones.getOrThrow(scope, milestoneId, 'Milestone');
    await this.access.assertCanAccess(user, milestone.projectId);
    if (milestone.status !== 'READY_FOR_REVIEW' || !milestone.approvalId) {
      throw conflict('MILESTONE_NOT_IN_REVIEW', 'This milestone is not waiting for review');
    }
    // The engine checks who may cancel and calls the handler, which moves the milestone back.
    await this.approvals.cancel(user, milestone.approvalId, 'Withdrawn by requester');
    return this.milestones.getOrThrow(scope, milestoneId, 'Milestone');
  }

  private announce(actorId: string, milestone: Milestone) {
    return this.bus.publish({
      type: 'milestone.updated',
      organizationId: milestone.organizationId,
      actorId,
      projectId: milestone.projectId,
      payload: {
        id: milestone.id,
        name: milestone.name,
        status: milestone.status,
        dueDate: milestone.dueDate,
      },
    });
  }
}
