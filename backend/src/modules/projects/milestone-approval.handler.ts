import type { EventBus } from '../../common/events';
import type { Clock } from '../../common/ports';
import type { ActorRef, ApprovalSubjectHandler } from '../approvals/approval-handler';
import type { Approval } from '../approvals/approvals.repository';
import type { MilestoneStatus } from '@site/shared';
import type { MilestoneDoc } from './plan.schema';
import type { MilestoneRepository } from './projects.repository';

/**
 * What a final approval decision does to a milestone:
 *  - approved: the milestone is COMPLETED and records when;
 *  - rejected or withdrawn: it goes back to PENDING so the team can keep working and ask again.
 * Safe to run twice: the move only happens from READY_FOR_REVIEW.
 */
export class MilestoneApprovalHandler implements ApprovalSubjectHandler {
  readonly type = 'MILESTONE_COMPLETION' as const;

  constructor(
    private readonly milestones: MilestoneRepository,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  onApproved(approval: Approval, decidedBy: ActorRef): Promise<void> {
    return this.move(approval, decidedBy, 'COMPLETED', { completedAt: this.clock.now() });
  }

  onRejected(approval: Approval, decidedBy: ActorRef): Promise<void> {
    return this.move(approval, decidedBy, 'PENDING', { approvalId: null });
  }

  onCancelled(approval: Approval, decidedBy: ActorRef): Promise<void> {
    return this.move(approval, decidedBy, 'PENDING', { approvalId: null });
  }

  private async move(
    approval: Approval,
    decidedBy: ActorRef,
    status: MilestoneStatus,
    extra: Partial<MilestoneDoc>,
  ): Promise<void> {
    const scope = { organizationId: approval.organizationId };
    const moved = await this.milestones.transition(
      scope,
      approval.subjectId,
      ['READY_FOR_REVIEW'],
      {
        status,
        ...extra,
      },
    );
    if (!moved) return;
    await this.bus.publish({
      type: 'milestone.updated',
      organizationId: scope.organizationId,
      actorId: decidedBy.id,
      projectId: moved.projectId,
      payload: { id: moved.id, name: moved.name, status: moved.status, dueDate: moved.dueDate },
    });
  }
}
