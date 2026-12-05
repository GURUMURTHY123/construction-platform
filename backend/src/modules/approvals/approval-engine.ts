import type { ApprovalStage, ApprovalType, DecisionInput } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { AppError, conflict, forbidden } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Clock } from '../../common/ports';
import type { TenantScope } from '../../common/tenancy';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { ActorRef, ApprovalHandlerRegistry } from './approval-handler';
import type { ApprovalHistoryEntry } from './approvals.schema';
import { toApprovalDto } from './approvals.mapper';
import type { Approval, ApprovalRepository } from './approvals.repository';
import type { WorkflowProvider } from './workflow-provider';

export interface OpenApprovalInput {
  type: ApprovalType;
  subjectId: string;
  projectId?: string | null;
  title: string;
  description?: string;
  amount?: number | null;
  requestedBy: ActorRef;
}

/**
 * The one place where things get approved. Nothing else can set an approval's status, so no stage can be
 * skipped: each decision is checked against the current stage and applied atomically.
 */
export class ApprovalEngine {
  constructor(
    private readonly approvals: ApprovalRepository,
    private readonly workflows: WorkflowProvider,
    private readonly handlers: ApprovalHandlerRegistry,
    private readonly access: ProjectAccess,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  /** Starts an approval at stage 0. Fails if the same subject already has one open. */
  async open(scope: TenantScope, input: OpenApprovalInput): Promise<Approval> {
    const stages = await this.workflows.stagesFor(scope, input.type, { amount: input.amount });
    const first = stages[0]!;
    let approval: Approval;
    try {
      approval = await this.approvals.insert(scope, {
        type: input.type,
        subjectId: input.subjectId,
        projectId: input.projectId ?? null,
        title: input.title,
        description: input.description ?? '',
        amount: input.amount ?? null,
        status: 'PENDING',
        stages,
        currentStage: 0,
        currentApproverRoles: first.approverRoles,
        requestedBy: input.requestedBy.id,
        requestedByName: input.requestedBy.name,
        history: [this.entry(0, first, 'REQUESTED', input.requestedBy, '')],
        outcomeApplied: false,
        version: 0,
        decidedAt: null,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw conflict('APPROVAL_ALREADY_OPEN', 'This item already has an approval in progress');
      }
      throw error;
    }
    await this.bus.publish({
      type: 'approval.created',
      organizationId: scope.organizationId,
      actorId: input.requestedBy.id,
      projectId: approval.projectId ?? undefined,
      payload: { approval: toApprovalDto(approval), stageIndex: 0 },
    });
    return approval;
  }

  /** Approve (moving to the next stage, or finishing) or reject (finishing, comment required). */
  async decide(actor: AuthUser, approvalId: string, input: DecisionInput): Promise<Approval> {
    const scope = scopeOf(actor);
    const approval = await this.approvals.getOrThrow(scope, approvalId, 'Approval');
    if (approval.projectId) await this.access.assertCanAccess(actor, approval.projectId);

    if (approval.status !== 'PENDING') {
      throw conflict('APPROVAL_ALREADY_DECIDED', 'This approval has already been decided');
    }
    if (actor.id === approval.requestedBy) {
      throw new AppError(403, 'SELF_APPROVAL', 'You cannot decide an approval you requested');
    }
    const stage = approval.stages[approval.currentStage]!;
    if (!this.mayDecide(actor, stage)) {
      throw new AppError(403, 'NOT_AN_APPROVER', 'Your role is not allowed to decide this stage');
    }

    const outcome = this.outcomeOf(approval, input.decision);
    const entry = this.entry(
      approval.currentStage,
      stage,
      input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      { id: actor.id, name: actor.name },
      input.comment ?? '',
    );
    const updated = await this.approvals.applyDecision(
      scope,
      approvalId,
      approval.currentStage,
      entry,
      outcome,
    );
    // Someone decided (or cancelled) between our read and our write: the atomic check refused us.
    if (!updated)
      throw conflict('APPROVAL_ALREADY_DECIDED', 'This approval was just decided by someone else');

    await this.announce(updated, actor.id, input.decision);
    if (updated.status !== 'PENDING')
      await this.applyOutcome(updated, { id: actor.id, name: actor.name });
    return updated;
  }

  /** The requester (or an organization admin) withdraws a pending approval. */
  async cancel(actor: AuthUser, approvalId: string, comment = ''): Promise<Approval> {
    const scope = scopeOf(actor);
    const approval = await this.approvals.getOrThrow(scope, approvalId, 'Approval');
    if (actor.id !== approval.requestedBy && actor.roleKey !== 'ORG_ADMIN') {
      throw forbidden('Only the requester or an administrator can cancel this');
    }
    const stage = approval.stages[approval.currentStage]!;
    const entry = this.entry(
      approval.currentStage,
      stage,
      'CANCELLED',
      { id: actor.id, name: actor.name },
      comment,
    );
    const updated = await this.approvals.applyCancellation(
      scope,
      approvalId,
      entry,
      this.clock.now(),
    );
    if (!updated)
      throw conflict('APPROVAL_ALREADY_DECIDED', 'This approval has already been decided');

    await this.announce(updated, actor.id, 'CANCEL');
    await this.applyOutcome(updated, { id: actor.id, name: actor.name });
    return updated;
  }

  /**
   * Safety net: if the server stopped between recording a decision and updating the subject, finish the
   * job now. Safe to repeat because handlers are idempotent. Returns how many were completed.
   */
  async applyPendingOutcomes(): Promise<number> {
    const stuck = await this.approvals.findUnappliedOutcomesAllTenants();
    let completed = 0;
    for (const approval of stuck) {
      const last = approval.history[approval.history.length - 1]!;
      try {
        await this.applyOutcome(approval, { id: last.actorId, name: last.actorName });
        completed++;
      } catch (error) {
        console.error(`could not apply outcome of approval ${approval.id}`, error);
      }
    }
    return completed;
  }

  // ----------------------------------------------------------------- helpers

  private async applyOutcome(approval: Approval, decidedBy: ActorRef): Promise<void> {
    const scope = { organizationId: approval.organizationId };
    const handler = this.handlers.get(approval.type);
    if (approval.status === 'APPROVED') await handler.onApproved(approval, decidedBy);
    else if (approval.status === 'REJECTED') await handler.onRejected(approval, decidedBy);
    else if (approval.status === 'CANCELLED') await handler.onCancelled(approval, decidedBy);
    await this.approvals.markOutcomeApplied(scope, approval.id);
  }

  /** Admins may decide whichever stage is current (they cannot skip ahead); others need a listed role. */
  private mayDecide(actor: AuthUser, stage: ApprovalStage): boolean {
    return actor.roleKey === 'ORG_ADMIN' || stage.approverRoles.includes(actor.roleKey);
  }

  /** Where does the approval go after this decision? */
  private outcomeOf(approval: Approval, decision: 'APPROVE' | 'REJECT') {
    const now = this.clock.now();
    if (decision === 'REJECT') {
      return {
        status: 'REJECTED' as const,
        currentStage: approval.currentStage,
        currentApproverRoles: [],
        decidedAt: now,
      };
    }
    const next = approval.currentStage + 1;
    if (next < approval.stages.length) {
      return {
        status: 'PENDING' as const,
        currentStage: next,
        currentApproverRoles: approval.stages[next]!.approverRoles,
        decidedAt: null,
      };
    }
    return {
      status: 'APPROVED' as const,
      currentStage: approval.currentStage,
      currentApproverRoles: [],
      decidedAt: now,
    };
  }

  private entry(
    stage: number,
    definition: ApprovalStage,
    action: ApprovalHistoryEntry['action'],
    actor: ActorRef,
    comment: string,
  ): ApprovalHistoryEntry {
    return {
      stage,
      stageLabel: definition.label,
      action,
      actorId: actor.id,
      actorName: actor.name,
      comment,
      at: this.clock.now(),
    };
  }

  private announce(approval: Approval, actorId: string, decision: 'APPROVE' | 'REJECT' | 'CANCEL') {
    const last = approval.history[approval.history.length - 1]!;
    return this.bus.publish({
      type: 'approval.updated',
      organizationId: approval.organizationId,
      actorId,
      projectId: approval.projectId ?? undefined,
      payload: {
        approval: toApprovalDto(approval),
        decision,
        comment: last.comment,
        stageIndex: approval.currentStage,
        requestedBy: approval.requestedBy,
      },
    });
  }
}
