import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import { ASSIGNMENT_STATUSES, CONTRACTOR_STATUSES } from '@site/shared';
import type { AssignmentStatus, ContractorStatus } from '@site/shared';

export interface ContractorDoc {
  organizationId: string;
  name: string;
  company: string;
  trade: string;
  email: string;
  phone: string;
  status: ContractorStatus;
  /** The contractor's login, if they have one. */
  userId: string | null;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssignmentDoc {
  organizationId: string;
  contractorId: string;
  /** Copied from the contractor so lists need no second lookup. */
  contractorName: string;
  projectId: string;
  scope: string;
  agreedCost: number;
  /**
   * Total of the invoices that count against the agreed cost (everything except rejected). Raised and
   * lowered only with guarded updates, so invoices can never add up to more than agreedCost.
   */
  invoicedAmount: number;
  status: AssignmentStatus;
  percentComplete: number;
  startDate: Date | null;
  endDate: Date | null;
  version: number;
  createdBy: string;
  createdAt: Date;
}

export interface ProgressDoc {
  organizationId: string;
  assignmentId: string;
  contractorId: string;
  projectId: string;
  percentComplete: number;
  notes: string;
  createdAt: Date;
}

const contractorSchema = new Schema<ContractorDoc>(
  {
    organizationId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    company: { type: String, required: true, trim: true },
    trade: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    status: { type: String, enum: CONTRACTOR_STATUSES, default: 'ACTIVE' },
    userId: { type: String, default: null },
    version: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
  },
  { timestamps: true },
);
contractorSchema.index({ organizationId: 1, email: 1 }, { unique: true });
contractorSchema.index({ organizationId: 1, status: 1, name: 1 });
contractorSchema.index({ organizationId: 1, trade: 1 });
contractorSchema.index({ organizationId: 1, name: 'text', company: 'text', trade: 'text' });

const assignmentSchema = new Schema<AssignmentDoc>(
  {
    organizationId: { type: String, required: true },
    contractorId: { type: String, required: true },
    contractorName: { type: String, required: true },
    projectId: { type: String, required: true },
    scope: { type: String, required: true, trim: true },
    agreedCost: { type: Number, required: true, min: 0 },
    invoicedAmount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ASSIGNMENT_STATUSES, default: 'ACTIVE' },
    percentComplete: { type: Number, default: 0, min: 0, max: 100 },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    version: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
assignmentSchema.index(
  { organizationId: 1, contractorId: 1, projectId: 1, scope: 1 },
  { unique: true },
);
assignmentSchema.index({ organizationId: 1, projectId: 1, status: 1 });
assignmentSchema.index({ organizationId: 1, contractorId: 1, status: 1 });

const progressSchema = new Schema<ProgressDoc>(
  {
    organizationId: { type: String, required: true },
    assignmentId: { type: String, required: true },
    contractorId: { type: String, required: true },
    projectId: { type: String, required: true },
    percentComplete: { type: Number, required: true, min: 0, max: 100 },
    notes: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
progressSchema.index({ organizationId: 1, assignmentId: 1, createdAt: -1 });

export const ContractorModel: Model<ContractorDoc> =
  (mongoose.models.Contractor as Model<ContractorDoc> | undefined) ??
  mongoose.model<ContractorDoc>('Contractor', contractorSchema);
export const AssignmentModel: Model<AssignmentDoc> =
  (mongoose.models.Assignment as Model<AssignmentDoc> | undefined) ??
  mongoose.model<AssignmentDoc>('Assignment', assignmentSchema);
export const ProgressModel: Model<ProgressDoc> =
  (mongoose.models.Progress as Model<ProgressDoc> | undefined) ??
  mongoose.model<ProgressDoc>('Progress', progressSchema);
