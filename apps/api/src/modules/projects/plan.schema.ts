import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { MilestoneStatus } from '@site/contracts';

export interface PhaseDoc {
  organizationId: string;
  projectId: string;
  name: string;
  order: number;
  startDate: Date;
  endDate: Date;
}

export interface MilestoneDoc {
  organizationId: string;
  projectId: string;
  phaseId: string;
  name: string;
  dueDate: Date;
  status: MilestoneStatus;
  completedAt: Date | null;
  approvalId: string | null;
}

const phaseSchema = new Schema<PhaseDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    order: { type: Number, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
  },
  { timestamps: true },
);
phaseSchema.index({ organizationId: 1, projectId: 1, order: 1 });

const milestoneSchema = new Schema<MilestoneDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    phaseId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    dueDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['PENDING', 'READY_FOR_REVIEW', 'COMPLETED'],
      default: 'PENDING',
    },
    completedAt: { type: Date, default: null },
    approvalId: { type: String, default: null },
  },
  { timestamps: true },
);
milestoneSchema.index({ organizationId: 1, projectId: 1, dueDate: 1 });
milestoneSchema.index({ organizationId: 1, status: 1, dueDate: 1 });
milestoneSchema.index({ organizationId: 1, phaseId: 1 });

export const PhaseModel: Model<PhaseDoc> =
  (mongoose.models.Phase as Model<PhaseDoc> | undefined) ??
  mongoose.model<PhaseDoc>('Phase', phaseSchema);
export const MilestoneModel: Model<MilestoneDoc> =
  (mongoose.models.Milestone as Model<MilestoneDoc> | undefined) ??
  mongoose.model<MilestoneDoc>('Milestone', milestoneSchema);
