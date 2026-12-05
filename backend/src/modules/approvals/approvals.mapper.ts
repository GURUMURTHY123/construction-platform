import type { ApprovalDto } from '@site/shared';
import type { Approval } from './approvals.repository';

export const toApprovalDto = (a: Approval): ApprovalDto => ({
  id: a.id,
  type: a.type,
  subjectId: a.subjectId,
  projectId: a.projectId,
  title: a.title,
  description: a.description,
  amount: a.amount,
  status: a.status,
  stages: a.stages,
  currentStage: a.currentStage,
  requestedBy: a.requestedBy,
  requestedByName: a.requestedByName,
  history: a.history.map((entry) => ({ ...entry, at: entry.at.toISOString() })),
  version: a.version,
  createdAt: a.createdAt.toISOString(),
  decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
});
