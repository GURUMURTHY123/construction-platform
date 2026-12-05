import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { ApprovalModel, ApprovalWorkflowModel } from './approvals.schema';
import type { ApprovalDoc, ApprovalHistoryEntry, ApprovalWorkflowDoc } from './approvals.schema';

export type Approval = ApprovalDoc & { id: string };
export type ApprovalWorkflow = ApprovalWorkflowDoc & { id: string };

/** What a decision changes on the approval. */
export interface ApprovalOutcome {
  status: ApprovalDoc['status'];
  currentStage: number;
  currentApproverRoles: string[];
  decidedAt: Date | null;
}

export class ApprovalRepository extends TenantRepository<ApprovalDoc> {
  constructor() {
    super(ApprovalModel);
  }

  /**
   * Applies a decision, but only if the approval is still PENDING at the stage the decider was looking at.
   * The check and the change are one atomic operation, so two simultaneous decisions cannot both win.
   * Returns null when someone else got there first.
   */
  async applyDecision(
    scope: TenantScope,
    id: string,
    atStage: number,
    entry: ApprovalHistoryEntry,
    outcome: ApprovalOutcome,
  ): Promise<Approval | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, status: 'PENDING', currentStage: atStage }),
        { $push: { history: entry }, $set: outcome, $inc: { version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }

  /** Cancels a pending approval at whatever stage it is in. */
  async applyCancellation(
    scope: TenantScope,
    id: string,
    entry: ApprovalHistoryEntry,
    decidedAt: Date,
  ): Promise<Approval | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, status: 'PENDING' }),
        {
          $push: { history: entry },
          $set: { status: 'CANCELLED', decidedAt },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }

  async markOutcomeApplied(scope: TenantScope, id: string): Promise<void> {
    await this.model.updateOne(this.scoped(scope, { _id: id }), { $set: { outcomeApplied: true } });
  }

  /** System job: decided approvals whose subject has not been updated yet, across all organizations. */
  async findUnappliedOutcomesAllTenants(limit = 100): Promise<Approval[]> {
    const rows = await this.model
      .find({ status: { $ne: 'PENDING' }, outcomeApplied: false })
      .limit(limit)
      .lean();
    return rows.map((row) => this.toPlain(row) as Approval);
  }
}

export class ApprovalWorkflowRepository extends TenantRepository<ApprovalWorkflowDoc> {
  constructor() {
    super(ApprovalWorkflowModel);
  }

  async upsert(
    scope: TenantScope,
    type: string,
    stages: ApprovalWorkflowDoc['stages'],
  ): Promise<void> {
    await this.model.updateOne(
      this.scoped(scope, { type }),
      { $set: { stages } },
      { upsert: true },
    );
  }

  async remove(scope: TenantScope, type: string): Promise<void> {
    await this.model.deleteOne(this.scoped(scope, { type }));
  }
}
