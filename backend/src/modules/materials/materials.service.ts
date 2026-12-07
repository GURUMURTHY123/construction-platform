import { randomUUID } from 'node:crypto';
import type {
  AdjustStockInput,
  CreateMaterialInput,
  ListMaterialsQuery,
  ListMovementsQuery,
  ReceiveStockInput,
  UpdateMaterialInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { diffFields } from '../../common/diff';
import { conflict } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import { containsFilter } from '../../common/search';
import { scopeOf } from '../../common/tenancy';
import type { InventoryService } from './inventory.service';
import { toMaterialDto } from './materials.mapper';
import type {
  Material,
  MaterialRepository,
  StockMovement,
  StockMovementRepository,
} from './materials.repository';

/** The material catalogue: creating and editing items, deliveries and manual corrections. */
export class MaterialService {
  constructor(
    private readonly materials: MaterialRepository,
    private readonly movements: StockMovementRepository,
    private readonly inventory: InventoryService,
    private readonly bus: EventBus,
  ) {}

  list(user: AuthUser, query: ListMaterialsQuery, page: PageRequest): Promise<Page<Material>> {
    const filter: Record<string, unknown> = {
      ...containsFilter(query.q, ['name', 'sku', 'supplier']),
    };
    if (query.unit) filter.unit = query.unit;
    if (query.supplier) filter.supplier = query.supplier;
    if (query.lowStock)
      filter.$expr = { $lte: [{ $subtract: ['$onHand', '$reserved'] }, '$reorderLevel'] };
    return this.materials.page(scopeOf(user), filter, page);
  }

  get(user: AuthUser, id: string): Promise<Material> {
    return this.materials.getOrThrow(scopeOf(user), id, 'Material');
  }

  /** Opening stock is recorded as a receipt, so the ledger explains every unit from the first day. */
  async create(user: AuthUser, input: CreateMaterialInput): Promise<Material> {
    const scope = scopeOf(user);
    let material: Material;
    try {
      material = await this.materials.insert(scope, {
        sku: input.sku,
        name: input.name,
        unit: input.unit,
        unitCost: input.unitCost,
        onHand: 0,
        reserved: 0,
        reorderLevel: input.reorderLevel,
        supplier: input.supplier,
        version: 0,
        createdBy: user.id,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw conflict('SKU_TAKEN', 'A material with this SKU already exists');
      }
      throw error;
    }
    if (input.onHand > 0) {
      await this.inventory.receive(scope, material.id, input.onHand, {
        actorId: user.id,
        uniqueKey: `open:${material.id}`,
        reason: 'Opening stock',
      });
    }
    const created = await this.materials.getOrThrow(scope, material.id, 'Material');
    await this.announce(user, created, 'CREATE');
    return created;
  }

  async update(user: AuthUser, id: string, input: UpdateMaterialInput): Promise<Material> {
    const scope = scopeOf(user);
    const current = await this.materials.getOrThrow(scope, id, 'Material');
    const { version, ...patch } = input;
    const updated = await this.materials.updateVersionedOrThrow(
      scope,
      id,
      version,
      patch,
      'Material',
      (c) => toMaterialDto(c),
    );
    await this.announce(
      user,
      updated,
      'EDIT',
      diffFields(current, updated, ['name', 'unitCost', 'reorderLevel', 'supplier']),
    );
    return updated;
  }

  async receive(user: AuthUser, id: string, input: ReceiveStockInput): Promise<Material> {
    const updated = await this.inventory.receive(scopeOf(user), id, input.quantity, {
      actorId: user.id,
      uniqueKey: `receipt:${id}:${randomUUID()}`,
      reason: input.reference ? `Delivery ${input.reference}` : 'Delivery',
    });
    return updated;
  }

  async adjust(user: AuthUser, id: string, input: AdjustStockInput): Promise<Material> {
    return this.inventory.adjust(scopeOf(user), id, input.delta, {
      actorId: user.id,
      uniqueKey: `adjust:${id}:${randomUUID()}`,
      reason: input.reason,
    });
  }

  async listMovements(
    user: AuthUser,
    id: string,
    query: ListMovementsQuery,
    page: PageRequest,
  ): Promise<Page<StockMovement>> {
    const scope = scopeOf(user);
    await this.materials.getOrThrow(scope, id, 'Material');
    const filter: Record<string, unknown> = { materialId: id };
    if (query.type) filter.type = query.type;
    if (query.projectId) filter.projectId = query.projectId;
    return this.movements.page(scope, filter, page);
  }

  private announce(user: AuthUser, material: Material, reason: string, changes: unknown[] = []) {
    return this.bus.publish({
      type: 'material.updated',
      organizationId: material.organizationId,
      actorId: user.id,
      payload: { material: toMaterialDto(material), reason, changes },
    });
  }
}
