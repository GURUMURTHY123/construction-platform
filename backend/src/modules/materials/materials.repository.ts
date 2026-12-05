import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { MaterialModel, StockMovementModel } from './materials.schema';
import type { MaterialDoc, StockMovementDoc } from './materials.schema';

export type Material = MaterialDoc & { id: string };
export type StockMovement = StockMovementDoc & { id: string };

/** A change to the two stock counters. */
export interface StockDelta {
  onHand: number;
  reserved: number;
}

export class MaterialRepository extends TenantRepository<MaterialDoc> {
  constructor() {
    super(MaterialModel);
  }

  /**
   * THE concurrency primitive. Applies a delta to the counters only if, afterwards, the stock invariant
   * still holds (reserved >= 0 and onHand >= reserved, which also means onHand >= 0). The check and the
   * change are one atomic operation on one document, so two simultaneous callers can never both take
   * the last units. Returns null when the guard refuses (or the material does not exist).
   */
  async applyDelta(scope: TenantScope, id: string, delta: StockDelta): Promise<Material | null> {
    if (!isValidId(id)) return null;
    const nextReserved = { $add: ['$reserved', delta.reserved] };
    const nextOnHand = { $add: ['$onHand', delta.onHand] };
    const updated = await this.model
      .findOneAndUpdate(
        {
          ...this.scoped(scope, { _id: id }),
          $expr: {
            $and: [
              { $gte: [nextReserved, 0] },
              { $gte: [{ $subtract: [nextOnHand, nextReserved] }, 0] },
            ],
          },
        },
        { $inc: { onHand: delta.onHand, reserved: delta.reserved, version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }
}

export class StockMovementRepository extends TenantRepository<StockMovementDoc> {
  constructor() {
    super(StockMovementModel);
  }

  /** Sums of the ledger for one material, used to verify the counters. */
  async totals(
    scope: TenantScope,
    materialId: string,
  ): Promise<{ onHand: number; reserved: number }> {
    const rows = await this.model.aggregate<{ _id: string; qty: number }>([
      { $match: { organizationId: scope.organizationId, materialId } },
      { $group: { _id: '$type', qty: { $sum: '$quantity' } } },
    ]);
    const sum = (type: string) => rows.find((r) => r._id === type)?.qty ?? 0;
    return {
      onHand: sum('RECEIPT') + sum('ADJUST') - sum('ISSUE'),
      reserved: sum('RESERVE') - sum('RELEASE') - sum('ISSUE'),
    };
  }
}
