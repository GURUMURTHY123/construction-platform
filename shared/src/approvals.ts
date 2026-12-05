import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';

export const APPROVAL_TYPES = [
  'MATERIAL_REQUEST',
  'CONTRACTOR_INVOICE',
  'MILESTONE_COMPLETION',
] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_ACTIONS = ['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];

export const approvalStageSchema = z.object({
  label: z.string().trim().min(2).max(80),
  /** Role keys (system or custom) whose holders may decide this stage. */
  approverRoles: z.array(z.string().trim().min(2).max(60)).min(1).max(10),
});
export type ApprovalStage = z.infer<typeof approvalStageSchema>;

export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    comment: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.decision === 'APPROVE' || (v.comment !== undefined && v.comment.length >= 3), {
    message: 'A comment of at least 3 characters is required when rejecting',
    path: ['comment'],
  });
export type DecisionInput = z.infer<typeof decisionSchema>;

export const setWorkflowSchema = z
  .object({ stages: z.array(approvalStageSchema).min(1).max(4) })
  .strict();
export type SetWorkflowInput = z.infer<typeof setWorkflowSchema>;

export const listApprovalsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(APPROVAL_STATUSES).optional(),
  type: z.enum(APPROVAL_TYPES).optional(),
  projectId: objectIdSchema.optional(),
  /** `toDecide`: waiting for me. `requestedByMe`: things I asked for. */
  view: z.enum(['toDecide', 'requestedByMe']).optional(),
});
export type ListApprovalsQuery = z.infer<typeof listApprovalsQuerySchema>;

export interface ApprovalHistoryEntryDto {
  stage: number;
  stageLabel: string;
  action: ApprovalAction;
  actorId: string;
  actorName: string;
  comment: string;
  at: string;
}

export interface ApprovalDto {
  id: string;
  type: ApprovalType;
  subjectId: string;
  projectId: string | null;
  title: string;
  description: string;
  amount: number | null;
  status: ApprovalStatus;
  stages: ApprovalStage[];
  currentStage: number;
  requestedBy: string;
  requestedByName: string;
  history: ApprovalHistoryEntryDto[];
  version: number;
  createdAt: string;
  decidedAt: string | null;
}

export interface WorkflowDto {
  type: ApprovalType;
  stages: ApprovalStage[];
  isDefault: boolean;
}
