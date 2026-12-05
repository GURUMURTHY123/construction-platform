import { MilestoneCompletionService } from '../modules/projects/milestone-completion.service';
import { MILESTONE_REJECTION_COMMENTS } from './data/text-pools';
import { ApprovalDriver } from './approval-driver';
import type { DecisionPlan } from './approval-driver';
import type { SeedContext, SeededMilestone, SeededOrganization } from './seed-context';

/**
 * Asks for milestones to be signed off, exactly as the team would, and then lets the reviewers decide.
 * The container only hands the completion service to its controller, so it is built here from the same
 * parts the container uses.
 */
export async function seedMilestoneApprovals(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const { container } = context;
  const completion = new MilestoneCompletionService(
    container.repositories.milestones,
    container.repositories.tasks,
    container.services.approvalEngine,
    container.services.projectAccess,
    container.bus,
  );
  const driver = new ApprovalDriver(container);

  for (const project of organization.projects) {
    const requester = project.engineers[0]!;
    const reviewers = { manager: project.managers[0]!, admin: organization.admin };

    for (const phase of project.phases) {
      for (const milestone of phase.milestones) {
        if (milestone.outcome === 'PENDING') continue;
        const requested = await completion.requestCompletion(requester, milestone.id);
        if (milestone.outcome === 'WITHDRAWN') {
          await completion.withdrawCompletion(requester, milestone.id);
          continue;
        }
        await driver.drive(
          organization.id,
          requested.approvalId!,
          reviewers,
          decisionFor(context, milestone),
        );
      }
    }
  }
}

function decisionFor(context: SeedContext, milestone: SeededMilestone): DecisionPlan {
  switch (milestone.outcome) {
    case 'COMPLETED':
      return { kind: 'APPROVE_ALL' };
    case 'REJECTED':
      return { kind: 'REJECT', comment: context.random.pick(MILESTONE_REJECTION_COMMENTS) };
    default:
      return { kind: 'LEAVE' };
  }
}
