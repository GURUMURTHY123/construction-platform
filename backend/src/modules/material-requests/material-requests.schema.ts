import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import { MATERIAL_REQUEST_STATUSES } from '@site/shared';
import type { MaterialRequestStatus } from '@site/shared';

export interface MaterialRequestDoc {
  organizationId: string;
  projectId: string;
  taskId: string | null;
  materialId: string;
  /** Copied at request time so the inbox can show them without extra lookups. */
  materialName: string;
  materialSku: string;
  quantity: number;
  note: string;
  status: MaterialRequestStatus;
  requestedBy: string;
  requestedByName: string;
  /** A client-chosen key that makes a retried request create only one request. */
  idempotencyKey: string | null;
  approvalId: string | null;
  decidedAt: Date | null;
  issuedAt: Date | null;
  version: number;
  createdAt: Date;
}

const materialRequestSchema = new Schema<MaterialRequestDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    taskId: { type: String, default: null },
    materialId: { type: String, required: true },
    materialName: { type: String, required: true },
    materialSku: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    note: { type: String, default: '' },
    status: { type: String, enum: MATERIAL_REQUEST_STATUSES, default: 'PENDING' },
    requestedBy: { type: String, required: true },
    requestedByName: { type: String, required: true },
    idempotencyKey: { type: String, default: null },
    approvalId: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    issuedAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
materialRequestSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
materialRequestSchema.index({ organizationId: 1, projectId: 1, createdAt: -1 });
materialRequestSchema.index({ organizationId: 1, requestedBy: 1, createdAt: -1 });
materialRequestSchema.index({ organizationId: 1, materialId: 1 });
materialRequestSchema.index({ organizationId: 1, taskId: 1, createdAt: -1 });
// A retried request (same key) cannot create a second row: the database refuses the duplicate.
materialRequestSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const MaterialRequestModel: Model<MaterialRequestDoc> =
  (mongoose.models.MaterialRequest as Model<MaterialRequestDoc> | undefined) ??
  mongoose.model<MaterialRequestDoc>('MaterialRequest', materialRequestSchema);
