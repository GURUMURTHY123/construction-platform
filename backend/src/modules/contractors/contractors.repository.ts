import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { AssignmentModel, ContractorModel, ProgressModel } from './contractors.schema';
import type { AssignmentDoc, ContractorDoc, ProgressDoc } from './contractors.schema';

export type Contractor = ContractorDoc & { id: string };
export type Assignment = AssignmentDoc & { id: string };
export type Progress = ProgressDoc & { id: string };

export class ContractorRepository extends TenantRepository<ContractorDoc> {
  constructor() {
    super(ContractorModel);
  }
}

export class AssignmentRepository extends TenantRepository<AssignmentDoc> {
  constructor() {
    super(AssignmentModel);
  }

  /**
   * Counts `amount` more of the assignment's agreed cost as invoiced, but only if it still fits. The check
   * and the change are one atomic update, so two invoices that together exceed the agreed cost cannot
   * both be accepted. (The comparison rounds to 2 places to avoid floating-point noise.)
   */
  async reserveInvoiced(
    scope: TenantScope,
    id: string,
    amount: number,
  ): Promise<Assignment | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        {
          ...this.scoped(scope, { _id: id, status: 'ACTIVE' }),
          $expr: { $lte: [{ $round: [{ $add: ['$invoicedAmount', amount] }, 2] }, '$agreedCost'] },
        },
        { $inc: { invoicedAmount: amount, version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }

  /** Gives invoiced cost back (an invoice was rejected, deleted or shrank). Never goes below zero. */
  async releaseInvoiced(scope: TenantScope, id: string, amount: number): Promise<void> {
    if (!isValidId(id)) return;
    await this.model.updateOne(
      { ...this.scoped(scope, { _id: id }), invoicedAmount: { $gte: amount } },
      { $inc: { invoicedAmount: -amount, version: 1 } },
    );
  }

  /** Raises the progress figure, but never lowers it: a stale or lower report matches nothing. */
  async raiseProgress(scope: TenantScope, id: string, percent: number): Promise<Assignment | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, status: 'ACTIVE', percentComplete: { $lte: percent } }),
        { $set: { percentComplete: percent }, $inc: { version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }
}

export class ProgressRepository extends TenantRepository<ProgressDoc> {
  constructor() {
    super(ProgressModel);
  }
}
