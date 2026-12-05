import type { AuthUser } from '../common/context';
import type { Container } from '../container';

export type DecisionPlan =
  /** Approve every stage until the approval is APPROVED. */
  | { kind: 'APPROVE_ALL' }
  /** Approve only the first `stages` stages and leave the rest waiting. */
  | { kind: 'APPROVE_STAGES'; stages: number }
  | { kind: 'REJECT'; comment: string }
  | { kind: 'LEAVE' };

export interface Reviewers {
  manager: AuthUser;
  admin: AuthUser;
}

/**
 * Walks an approval through its workflow the way real people would: for each stage, someone holding one of
 * the stage's roles decides. Every decision goes through ApprovalEngine.decide, so all rules (stage order,
 * no self-approval, project access) and side effects (stock, invoice status, milestone status) apply.
 */
export class ApprovalDriver {
  constructor(private readonly container: Container) {}

  async drive(
    organizationId: string,
    approvalId: string,
    reviewers: Reviewers,
    plan: DecisionPlan,
  ): Promise<void> {
    if (plan.kind === 'LEAVE') return;
    const { approvals } = this.container.repositories;
    const { approvalEngine } = this.container.services;
    const scope = { organizationId };

    let approvedStages = 0;
    for (;;) {
      const approval = await approvals.getOrThrow(scope, approvalId, 'Approval');
      if (approval.status !== 'PENDING') return;
      if (plan.kind === 'APPROVE_STAGES' && approvedStages >= plan.stages) return;

      const stage = approval.stages[approval.currentStage]!;
      const actor = stage.approverRoles.includes('PROJECT_MANAGER')
        ? reviewers.manager
        : reviewers.admin;
      if (plan.kind === 'REJECT') {
        await approvalEngine.decide(actor, approvalId, {
          decision: 'REJECT',
          comment: plan.comment,
        });
        return;
      }
      await approvalEngine.decide(actor, approvalId, { decision: 'APPROVE' });
      approvedStages++;
    }
  }
}
