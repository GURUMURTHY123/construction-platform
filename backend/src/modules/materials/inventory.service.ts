import type { MovementType } from '@site/shared';
import { conflict, notFound, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { TenantScope } from '../../common/tenancy';
import { toMaterialDto } from './materials.mapper';
import type {
  Material,
  MaterialRepository,
  StockDelta,
  StockMovementRepository,
} from './materials.repository';

/** Who did it, why, and the key that makes this business operation recordable only once. */
export interface MovementContext {
  actorId: string | null;
  uniqueKey: string;
  requestId?: string;
  projectId?: string;
  reason?: string;
}

/**
 * Every change to stock goes through here. Each operation is ONE atomic guarded update of the counters
 * (see MaterialRepository.applyDelta) followed by one append-only ledger row. Nothing reads the stock and
 * then writes it, so concurrent callers cannot over-allocate.
 *
 *   reserve  : promise units to a request          reserved += q
 *   release  : give a promise back                  reserved -= q
 *   issue    : hand the units out                   onHand -= q, reserved -= q
 *   receive  : a delivery arrives                   onHand += q
 *   adjust   : a manual correction                  onHand += delta (may be negative)
 */
export class InventoryService {
  constructor(
    private readonly materials: MaterialRepository,
    private readonly movements: StockMovementRepository,
    private readonly bus: EventBus,
  ) {}

  reserve(scope: TenantScope, materialId: string, quantity: number, ctx: MovementContext) {
    return this.apply(
      scope,
      materialId,
      'RESERVE',
      quantity,
      { onHand: 0, reserved: quantity },
      ctx,
    );
  }

  release(scope: TenantScope, materialId: string, quantity: number, ctx: MovementContext) {
    return this.apply(
      scope,
      materialId,
      'RELEASE',
      quantity,
      { onHand: 0, reserved: -quantity },
      ctx,
    );
  }

  issue(scope: TenantScope, materialId: string, quantity: number, ctx: MovementContext) {
    return this.apply(
      scope,
      materialId,
      'ISSUE',
      quantity,
      { onHand: -quantity, reserved: -quantity },
      ctx,
    );
  }

  receive(scope: TenantScope, materialId: string, quantity: number, ctx: MovementContext) {
    return this.apply(
      scope,
      materialId,
      'RECEIPT',
      quantity,
      { onHand: quantity, reserved: 0 },
      ctx,
    );
  }

  adjust(scope: TenantScope, materialId: string, delta: number, ctx: MovementContext) {
    return this.apply(scope, materialId, 'ADJUST', delta, { onHand: delta, reserved: 0 }, ctx);
  }

  /** Do the counters agree with what the ledger says happened? Used by tests and operations checks. */
  async verifyConsistency(scope: TenantScope, materialId: string) {
    const material = await this.materials.getOrThrow(scope, materialId, 'Material');
    const ledger = await this.movements.totals(scope, materialId);
    return {
      consistent: material.onHand === ledger.onHand && material.reserved === ledger.reserved,
      counters: { onHand: material.onHand, reserved: material.reserved },
      ledger,
    };
  }

  private async apply(
    scope: TenantScope,
    materialId: string,
    type: MovementType,
    quantity: number,
    delta: StockDelta,
    ctx: MovementContext,
  ): Promise<Material> {
    // A repeat of an operation we already recorded changes nothing.
    if (await this.movements.findOne(scope, { uniqueKey: ctx.uniqueKey })) {
      return this.materials.getOrThrow(scope, materialId, 'Material');
    }

    const updated = await this.materials.applyDelta(scope, materialId, delta);
    if (!updated) throw await this.explainRefusal(scope, materialId, type, quantity);

    try {
      await this.movements.insert(scope, {
        materialId,
        type,
        quantity,
        onHandAfter: updated.onHand,
        reservedAfter: updated.reserved,
        projectId: ctx.projectId ?? null,
        requestId: ctx.requestId ?? null,
        actorId: ctx.actorId,
        reason: ctx.reason ?? '',
        uniqueKey: ctx.uniqueKey,
      });
    } catch (error) {
      // The ledger could not record this change, so undo it: counters and ledger must always agree.
      await this.materials.applyDelta(scope, materialId, {
        onHand: -delta.onHand,
        reserved: -delta.reserved,
      });
      if ((error as { code?: number }).code === 11000) {
        // This very operation was already recorded once, so it counts as done: report the stock as it is.
        return this.materials.getOrThrow(scope, materialId, 'Material');
      }
      throw error;
    }

    await this.bus.publish({
      type: 'material.updated',
      organizationId: scope.organizationId,
      actorId: ctx.actorId,
      projectId: ctx.projectId,
      payload: { material: toMaterialDto(updated), reason: type, requestId: ctx.requestId },
    });
    return updated;
  }

  /** Why did the guard say no? Tells "no such material" apart from "not enough stock". */
  private async explainRefusal(
    scope: TenantScope,
    materialId: string,
    type: MovementType,
    quantity: number,
  ) {
    const material = await this.materials.findById(scope, materialId);
    if (!material) return notFound('Material');
    if (type === 'RESERVE') {
      return unprocessable('INSUFFICIENT_STOCK', 'Not enough stock available', {
        available: material.onHand - material.reserved,
        requested: quantity,
        sku: material.sku,
      });
    }
    if (type === 'ADJUST') {
      return unprocessable(
        'STOCK_BELOW_RESERVED',
        'Stock cannot drop below what is already reserved',
        {
          onHand: material.onHand,
          reserved: material.reserved,
          adjustment: quantity,
        },
      );
    }
    return conflict(
      'INVENTORY_INCONSISTENT',
      `Cannot ${type.toLowerCase()} ${quantity} units: the counters would break`,
      {
        onHand: material.onHand,
        reserved: material.reserved,
      },
    );
  }
}
