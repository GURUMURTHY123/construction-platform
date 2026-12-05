import { MATERIAL_CATALOGUE } from './data/materials';
import type { MaterialSeed } from './data/materials';
import type { SeedContext, SeededOrganization, StockProfile } from './seed-context';

/** Price differences between organizations' suppliers. */
const PRICE_FACTORS = [1, 1.04, 0.97];

/**
 * Each organization stocks 20 of the 22 catalogue items. Some are well stocked, some already at or below
 * their reorder level, and some hold so little that a pending request will reserve all of it.
 */
export async function seedMaterials(
  context: SeedContext,
  organization: SeededOrganization,
  organizationIndex: number,
): Promise<void> {
  const { materials } = context.container.services;
  const stocked = MATERIAL_CATALOGUE.filter(
    (_item, index) => index !== organizationIndex && index !== organizationIndex + 11,
  );

  for (const [index, item] of stocked.entries()) {
    const stock = stockProfile(index, organizationIndex);
    const onHand = openingStock(item, stock);
    const created = await materials.create(organization.admin, {
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      unitCost: Math.round(item.unitCost * PRICE_FACTORS[organizationIndex]! * 100) / 100,
      onHand,
      reorderLevel: item.reorderLevel,
      supplier: organization.seed.suppliers[index % organization.seed.suppliers.length]!,
    });
    organization.materials.push({ id: created.id, seed: item, stock, onHand });
  }

  await recordDeliveriesAndCorrections(context, organization);
}

function stockProfile(index: number, organizationIndex: number): StockProfile {
  const slot = (index + organizationIndex * 3) % 10;
  if (slot === 0 || slot === 5) return 'LOW';
  if (slot === 7) return 'RESERVED';
  return 'WELL';
}

function openingStock(item: MaterialSeed, stock: StockProfile): number {
  if (stock === 'LOW') return Math.max(1, Math.round(item.reorderLevel * 0.6));
  if (stock === 'RESERVED') return Math.max(5, Math.round(item.onHand * 0.06));
  return item.onHand;
}

/** A few later deliveries and stock count corrections, so the stock ledger has more than opening rows. */
async function recordDeliveriesAndCorrections(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  const { materials } = context.container.services;
  const wellStocked = organization.materials.filter((material) => material.stock === 'WELL');

  for (const [index, material] of wellStocked.slice(0, 3).entries()) {
    await materials.receive(organization.admin, material.id, {
      quantity: Math.round(material.seed.reorderLevel * (1 + index)),
      reference: `DN-${4500 + index * 17}`,
    });
  }
  for (const material of wellStocked.slice(3, 5)) {
    await materials.adjust(organization.admin, material.id, {
      delta: -Math.round(material.seed.reorderLevel * 0.1),
      reason: 'Damaged in storage, found at stock count',
    });
  }
}
