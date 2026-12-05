import type { TenantScope } from '../../common/tenancy';
import type { AssignmentRepository } from '../contractors/contractors.repository';
import type { Invoice, InvoiceRepository } from './invoices.repository';

/**
 * Keeps an assignment's "invoiced so far" in step with its invoices. An invoice counts against the agreed
 * cost from the moment it is drafted until it is rejected or deleted.
 */
export class InvoiceCost {
  constructor(
    private readonly assignments: AssignmentRepository,
    private readonly invoices: InvoiceRepository,
  ) {}

  /** Reserve `amount` of the agreed cost; false if it would exceed it. */
  async reserve(scope: TenantScope, assignmentId: string, amount: number): Promise<boolean> {
    return (await this.assignments.reserveInvoiced(scope, assignmentId, amount)) !== null;
  }

  async release(scope: TenantScope, assignmentId: string, amount: number): Promise<void> {
    await this.assignments.releaseInvoiced(scope, assignmentId, amount);
  }

  /** Give back an invoice's cost, once, no matter how many times this is called. */
  async releaseInvoice(scope: TenantScope, invoice: Invoice): Promise<void> {
    if (await this.invoices.releaseReservationFlag(scope, invoice.id)) {
      await this.assignments.releaseInvoiced(scope, invoice.assignmentId, invoice.amount);
    }
  }
}
