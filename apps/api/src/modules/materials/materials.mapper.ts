import type { MaterialDto, StockMovementDto } from '@site/contracts';
import type { Material, StockMovement } from './materials.repository';

export const toMaterialDto = (m: Material): MaterialDto => {
  const available = m.onHand - m.reserved;
  return {
    id: m.id,
    sku: m.sku,
    name: m.name,
    unit: m.unit,
    unitCost: m.unitCost,
    onHand: m.onHand,
    reserved: m.reserved,
    available,
    reorderLevel: m.reorderLevel,
    lowStock: available <= m.reorderLevel,
    supplier: m.supplier,
    version: m.version,
    createdAt: m.createdAt.toISOString(),
  };
};

export const toMovementDto = (m: StockMovement): StockMovementDto => ({
  id: m.id,
  materialId: m.materialId,
  type: m.type,
  quantity: m.quantity,
  onHandAfter: m.onHandAfter,
  reservedAfter: m.reservedAfter,
  projectId: m.projectId,
  requestId: m.requestId,
  actorId: m.actorId,
  reason: m.reason,
  createdAt: m.createdAt.toISOString(),
});
