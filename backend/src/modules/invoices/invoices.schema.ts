import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import { INVOICE_STATUSES } from '@site/shared';
import type { InvoiceStatus } from '@site/shared';

export interface InvoiceDoc {
  organizationId: string;
  number: string;
  projectId: string;
  contractorId: string;
  contractorName: string;
  assignmentId: string;
  taskId: string | null;
  taskTitle: string | null;
  amount: number;
  description: string;
  status: InvoiceStatus;
  approvalId: string | null;
  rejectionReason: string;
  /**
   * True while this invoice counts against its assignment's agreed cost. Cleared (once) when the invoice is
   * rejected or deleted, so the cost is given back exactly one time.
   */
  reservationHeld: boolean;
  submittedAt: Date | null;
  paidAt: Date | null;
  version: number;
  createdBy: string;
  createdAt: Date;
}

const invoiceSchema = new Schema<InvoiceDoc>(
  {
    organizationId: { type: String, required: true },
    number: { type: String, required: true },
    projectId: { type: String, required: true },
    contractorId: { type: String, required: true },
    contractorName: { type: String, required: true },
    assignmentId: { type: String, required: true },
    taskId: { type: String, default: null },
    taskTitle: { type: String, default: null },
    amount: { type: Number, required: true, min: 0 },
    description: { type: String, required: true },
    status: { type: String, enum: INVOICE_STATUSES, default: 'DRAFT' },
    approvalId: { type: String, default: null },
    rejectionReason: { type: String, default: '' },
    reservationHeld: { type: Boolean, default: true },
    submittedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
invoiceSchema.index({ organizationId: 1, number: 1 }, { unique: true });
invoiceSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
invoiceSchema.index({ organizationId: 1, contractorId: 1, createdAt: -1 });
invoiceSchema.index({ organizationId: 1, projectId: 1, status: 1 });
invoiceSchema.index({ organizationId: 1, assignmentId: 1 });
invoiceSchema.index({ organizationId: 1, taskId: 1 });

export const InvoiceModel: Model<InvoiceDoc> =
  (mongoose.models.Invoice as Model<InvoiceDoc> | undefined) ??
  mongoose.model<InvoiceDoc>('Invoice', invoiceSchema);
