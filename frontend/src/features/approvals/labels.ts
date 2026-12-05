import type { ApprovalAction, ApprovalStatus, ApprovalType } from '@site/shared';
import type { Tone } from '@/components/ui';

export const APPROVAL_TYPE_LABELS: Record<ApprovalType, { label: string; tone: Tone }> = {
  MATERIAL_REQUEST: { label: 'Material request', tone: 'info' },
  CONTRACTOR_INVOICE: { label: 'Contractor invoice', tone: 'brand' },
  MILESTONE_COMPLETION: { label: 'Milestone completion', tone: 'success' },
};

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

/** Past-tense wording for the history timeline: "Asha Rao approved". */
export const HISTORY_VERBS: Record<ApprovalAction, string> = {
  REQUESTED: 'requested approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
};
