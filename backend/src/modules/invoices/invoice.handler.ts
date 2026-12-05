import type { InvoiceStatus } from '@site/shared';
import type { EventBus } from '../../common/events';
import type { ActorRef, ApprovalSubjectHandler } from '../approvals/approval-handler';
import type { Approval } from '../approvals/approvals.repository';
import type { InvoiceCost } from './invoice-cost';
import { toInvoiceDto } from './invoices.mapper';
import type { InvoiceRepository } from './invoices.repository';

/**
 * What a final approval decision does to a contractor invoice:
 *  - approved: the invoice becomes APPROVED, ready to be paid;
 *  - rejected: the invoice becomes REJECTED with the reviewer's comment, and its cost is given back;
 *  - cancelled (the contractor withdrew it): it returns to DRAFT and keeps its place against the cost.
 * Safe to run twice: the status change is guarded and the cost release happens once.
 */
export class InvoiceApprovalHandler implements ApprovalSubjectHandler {
  readonly type = 'CONTRACTOR_INVOICE' as const;

  constructor(
    private readonly invoices: InvoiceRepository,
    private readonly cost: InvoiceCost,
    private readonly bus: EventBus,
  ) {}

  async onApproved(approval: Approval, decidedBy: ActorRef): Promise<void> {
    await this.move(approval, decidedBy, 'APPROVED', {});
  }

  async onRejected(approval: Approval, decidedBy: ActorRef): Promise<void> {
    const reason = approval.history[approval.history.length - 1]?.comment ?? '';
    const invoice = await this.move(approval, decidedBy, 'REJECTED', { rejectionReason: reason });
    if (invoice)
      await this.cost.releaseInvoice({ organizationId: invoice.organizationId }, invoice);
  }

  async onCancelled(approval: Approval, decidedBy: ActorRef): Promise<void> {
    await this.move(approval, decidedBy, 'DRAFT', { approvalId: null, submittedAt: null });
  }

  private async move(
    approval: Approval,
    decidedBy: ActorRef,
    status: InvoiceStatus,
    extra: object,
  ) {
    const scope = { organizationId: approval.organizationId };
    const moved = await this.invoices.transition(scope, approval.subjectId, ['SUBMITTED'], {
      status,
      ...extra,
    });
    if (moved) {
      await this.bus.publish({
        type: 'invoice.updated',
        organizationId: scope.organizationId,
        actorId: decidedBy.id,
        projectId: moved.projectId,
        payload: { invoice: toInvoiceDto(moved), status, contractorId: moved.contractorId },
      });
    }
    return moved ?? (await this.invoices.findById(scope, approval.subjectId));
  }
}
