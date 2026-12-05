import type { InvoiceStatus } from '@site/shared';
import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { InvoiceModel } from './invoices.schema';
import type { InvoiceDoc } from './invoices.schema';

export type Invoice = InvoiceDoc & { id: string };

export class InvoiceRepository extends TenantRepository<InvoiceDoc> {
  constructor() {
    super(InvoiceModel);
  }

  /**
   * Moves an invoice to a new status, but only if it is currently in one of the `from` statuses. One atomic
   * operation, so of two simultaneous attempts exactly one succeeds; the loser gets null.
   */
  async transition(
    scope: TenantScope,
    id: string,
    from: InvoiceStatus[],
    patch: Partial<InvoiceDoc>,
  ): Promise<Invoice | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, status: { $in: from } }),
        { $set: patch, $inc: { version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }

  /**
   * Stops the invoice counting against its assignment, once. Returns true only for the call that flipped
   * the flag, so the caller gives the cost back exactly one time even if this runs twice.
   */
  async releaseReservationFlag(scope: TenantScope, id: string): Promise<boolean> {
    if (!isValidId(id)) return false;
    const updated = await this.model
      .findOneAndUpdate(this.scoped(scope, { _id: id, reservationHeld: true }), {
        $set: { reservationHeld: false },
      })
      .lean();
    return updated !== null;
  }

  async deleteIfStatus(scope: TenantScope, id: string, status: InvoiceStatus): Promise<boolean> {
    if (!isValidId(id)) return false;
    const result = await this.model.deleteOne(this.scoped(scope, { _id: id, status }));
    return result.deletedCount === 1;
  }
}
