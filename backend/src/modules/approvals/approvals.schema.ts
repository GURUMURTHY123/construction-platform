import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import { APPROVAL_ACTIONS, APPROVAL_STATUSES, APPROVAL_TYPES } from '@site/shared';
import type { ApprovalAction, ApprovalStage, ApprovalStatus, ApprovalType } from '@site/shared';

export interface ApprovalHistoryEntry {
  stage: number;
  stageLabel: string;
  action: ApprovalAction;
  actorId: string;
  actorName: string;
  comment: string;
  at: Date;
}

export interface ApprovalDoc {
  organizationId: string;
  type: ApprovalType;
  /** The thing being approved (a material request, an invoice, a milestone). */
  subjectId: string;
  projectId: string | null;
  title: string;
  description: string;
  amount: number | null;
  status: ApprovalStatus;
  stages: ApprovalStage[];
  currentStage: number;
  /** Roles allowed to decide the current stage (copied here so "waiting for me" is an indexed lookup). */
  currentApproverRoles: string[];
  requestedBy: string;
  requestedByName: string;
  history: ApprovalHistoryEntry[];
  /** False until the subject (the request, the invoice) has been updated to match the final decision. */
  outcomeApplied: boolean;
  version: number;
  decidedAt: Date | null;
  createdAt: Date;
}

export interface ApprovalWorkflowDoc {
  organizationId: string;
  type: ApprovalType;
  stages: ApprovalStage[];
}

const stageSchema = new Schema({ label: String, approverRoles: [String] }, { _id: false });

const approvalSchema = new Schema<ApprovalDoc>(
  {
    organizationId: { type: String, required: true },
    type: { type: String, enum: APPROVAL_TYPES, required: true },
    subjectId: { type: String, required: true },
    projectId: { type: String, default: null },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    amount: { type: Number, default: null },
    status: { type: String, enum: APPROVAL_STATUSES, default: 'PENDING' },
    stages: { type: [stageSchema], required: true },
    currentStage: { type: Number, default: 0 },
    currentApproverRoles: { type: [String], default: [] },
    requestedBy: { type: String, required: true },
    requestedByName: { type: String, required: true },
    history: {
      type: [
        new Schema(
          {
            stage: Number,
            stageLabel: String,
            action: { type: String, enum: APPROVAL_ACTIONS },
            actorId: String,
            actorName: String,
            comment: { type: String, default: '' },
            at: Date,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    outcomeApplied: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
approvalSchema.index({ organizationId: 1, status: 1, type: 1, createdAt: -1 });
approvalSchema.index({ organizationId: 1, projectId: 1, status: 1 });
approvalSchema.index({ organizationId: 1, requestedBy: 1, createdAt: -1 });
approvalSchema.index({ organizationId: 1, status: 1, currentApproverRoles: 1 });
// Only one open approval per subject: asking again while one is pending is refused by the database.
approvalSchema.index(
  { organizationId: 1, type: 1, subjectId: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);
approvalSchema.index({ status: 1, outcomeApplied: 1 });

const workflowSchema = new Schema<ApprovalWorkflowDoc>(
  {
    organizationId: { type: String, required: true },
    type: { type: String, enum: APPROVAL_TYPES, required: true },
    stages: { type: [stageSchema], required: true },
  },
  { timestamps: true },
);
workflowSchema.index({ organizationId: 1, type: 1 }, { unique: true });

export const ApprovalModel: Model<ApprovalDoc> =
  (mongoose.models.Approval as Model<ApprovalDoc> | undefined) ??
  mongoose.model<ApprovalDoc>('Approval', approvalSchema);
export const ApprovalWorkflowModel: Model<ApprovalWorkflowDoc> =
  (mongoose.models.ApprovalWorkflow as Model<ApprovalWorkflowDoc> | undefined) ??
  mongoose.model<ApprovalWorkflowDoc>('ApprovalWorkflow', workflowSchema);
