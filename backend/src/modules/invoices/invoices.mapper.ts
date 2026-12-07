import type { InvoiceDto } from '@site/shared';
import type { Invoice } from './invoices.repository';

export const toInvoiceDto = (i: Invoice): InvoiceDto => ({
  id: i.id,
  number: i.number,
  projectId: i.projectId,
  contractorId: i.contractorId,
  contractorName: i.contractorName,
  assignmentId: i.assignmentId,
  taskId: i.taskId ?? null,
  taskTitle: i.taskTitle ?? null,
  amount: i.amount,
  description: i.description,
  status: i.status,
  approvalId: i.approvalId,
  rejectionReason: i.rejectionReason,
  submittedAt: i.submittedAt ? i.submittedAt.toISOString() : null,
  paidAt: i.paidAt ? i.paidAt.toISOString() : null,
  version: i.version,
  createdAt: i.createdAt.toISOString(),
});
