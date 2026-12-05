import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, roundMoney } from './common';

export const MATERIAL_UNITS = [
  'PIECE',
  'METER',
  'FEET',
  'ROLL',
  'LITER',
  'KILOGRAM',
  'BAG',
  'BOX',
  'PACK',
  'SHEET',
  'SQUARE_FEET',
  'CUBIC_FEET',
  'CAN',
  'TUBE',
  'OTHER',
] as const;
export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

/**
 * Quantities are whole numbers of the material's unit. Whole numbers keep every stock comparison exact
 * (no 0.1 + 0.2 surprises); a material measured in fractions should use a smaller unit (cm instead of m).
 */
const quantity = z.number().int().min(0).max(100_000_000);
const positiveQuantity = z.number().int().min(1).max(100_000_000);

export const MOVEMENT_TYPES = ['RESERVE', 'RELEASE', 'ISSUE', 'ADJUST', 'RECEIPT'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const createMaterialSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{1,29}$/, 'Letters, numbers and hyphens, 2-30 characters'),
  name: z.string().trim().min(2).max(120),
  unit: z.enum(MATERIAL_UNITS),
  unitCost: z.number().min(0).max(100_000_000).transform(roundMoney),
  onHand: quantity.default(0),
  reorderLevel: quantity.default(0),
  supplier: z.string().trim().max(120).default(''),
});
export type CreateMaterialInput = z.infer<typeof createMaterialSchema>;

/** Stock counts are not editable here; they change only through receipts, adjustments and requests. */
export const updateMaterialSchema = z
  .object({
    version: z.number().int().min(0),
    name: z.string().trim().min(2).max(120).optional(),
    unitCost: z.number().min(0).max(100_000_000).transform(roundMoney).optional(),
    reorderLevel: quantity.optional(),
    supplier: z.string().trim().max(120).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 1, 'Nothing to update');
export type UpdateMaterialInput = z.infer<typeof updateMaterialSchema>;

export const adjustStockSchema = z
  .object({
    delta: z
      .number()
      .int()
      .min(-100_000_000)
      .max(100_000_000)
      .refine((n) => n !== 0, 'delta must not be zero'),
    reason: z.string().trim().min(3).max(200),
  })
  .strict();
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export const receiveStockSchema = z
  .object({
    quantity: positiveQuantity,
    reference: z.string().trim().max(120).default(''),
  })
  .strict();
export type ReceiveStockInput = z.infer<typeof receiveStockSchema>;

export const listMaterialsQuerySchema = paginationQuerySchema.extend({
  lowStock: z.enum(['true']).optional(),
  unit: z.enum(MATERIAL_UNITS).optional(),
  supplier: z.string().trim().max(120).optional(),
});
export type ListMaterialsQuery = z.infer<typeof listMaterialsQuerySchema>;

export const listMovementsQuerySchema = paginationQuerySchema.extend({
  type: z.enum(MOVEMENT_TYPES).optional(),
  projectId: objectIdSchema.optional(),
});
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;

export interface MaterialDto {
  id: string;
  sku: string;
  name: string;
  unit: MaterialUnit;
  unitCost: number;
  onHand: number;
  reserved: number;
  /** onHand minus reserved: what can still be requested. */
  available: number;
  reorderLevel: number;
  lowStock: boolean;
  supplier: string;
  version: number;
  createdAt: string;
}

export interface StockMovementDto {
  id: string;
  materialId: string;
  type: MovementType;
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  projectId: string | null;
  requestId: string | null;
  actorId: string | null;
  reason: string;
  createdAt: string;
}
