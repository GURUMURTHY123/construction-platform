import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { MaterialUnit, MovementType } from '@site/contracts';
import { MATERIAL_UNITS, MOVEMENT_TYPES } from '@site/contracts';

export interface MaterialDoc {
  organizationId: string;
  sku: string;
  name: string;
  unit: MaterialUnit;
  unitCost: number;
  /** Physically in stock. */
  onHand: number;
  /** Promised to approved or pending requests. Invariant: 0 <= reserved <= onHand. */
  reserved: number;
  reorderLevel: number;
  supplier: string;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface StockMovementDoc {
  organizationId: string;
  materialId: string;
  type: MovementType;
  /** Always positive, except ADJUST which carries a signed correction. */
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  projectId: string | null;
  requestId: string | null;
  actorId: string | null;
  reason: string;
  /** One movement per business operation: a repeated operation cannot be recorded twice. */
  uniqueKey: string;
  createdAt: Date;
}

const materialSchema = new Schema<MaterialDoc>(
  {
    organizationId: { type: String, required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    unit: { type: String, enum: MATERIAL_UNITS, required: true },
    unitCost: { type: Number, required: true, min: 0 },
    onHand: { type: Number, required: true, min: 0, default: 0 },
    reserved: { type: Number, required: true, min: 0, default: 0 },
    reorderLevel: { type: Number, required: true, min: 0, default: 0 },
    supplier: { type: String, default: '' },
    version: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
  },
  { timestamps: true },
);
materialSchema.index({ organizationId: 1, sku: 1 }, { unique: true });
materialSchema.index({ organizationId: 1, name: 1 });
materialSchema.index({ organizationId: 1, supplier: 1 });
materialSchema.index({ organizationId: 1, createdAt: -1 });
materialSchema.index({ organizationId: 1, name: 'text', sku: 'text', supplier: 'text' });

const movementSchema = new Schema<StockMovementDoc>(
  {
    organizationId: { type: String, required: true },
    materialId: { type: String, required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    quantity: { type: Number, required: true },
    onHandAfter: { type: Number, required: true },
    reservedAfter: { type: Number, required: true },
    projectId: { type: String, default: null },
    requestId: { type: String, default: null },
    actorId: { type: String, default: null },
    reason: { type: String, default: '' },
    uniqueKey: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
movementSchema.index({ organizationId: 1, materialId: 1, createdAt: -1 });
movementSchema.index({ organizationId: 1, uniqueKey: 1 }, { unique: true });
movementSchema.index({ organizationId: 1, requestId: 1 });

/** The stock ledger is append-only, like the audit trail. */
movementSchema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'replaceOne',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
  ],
  function () {
    throw new Error('The stock ledger is append-only');
  },
);

export const MaterialModel: Model<MaterialDoc> =
  (mongoose.models.Material as Model<MaterialDoc> | undefined) ??
  mongoose.model<MaterialDoc>('Material', materialSchema);
export const StockMovementModel: Model<StockMovementDoc> =
  (mongoose.models.StockMovement as Model<StockMovementDoc> | undefined) ??
  mongoose.model<StockMovementDoc>('StockMovement', movementSchema);
