import type { AssignmentDto, ContractorDto, ProgressDto } from '@site/shared';
import { roundMoney } from '@site/shared';
import type { Assignment, Contractor, Progress } from './contractors.repository';

export const toContractorDto = (c: Contractor): ContractorDto => ({
  id: c.id,
  name: c.name,
  company: c.company,
  trade: c.trade,
  email: c.email,
  phone: c.phone,
  status: c.status,
  hasLogin: c.userId !== null,
  version: c.version,
  createdAt: c.createdAt.toISOString(),
});

export const toAssignmentDto = (a: Assignment): AssignmentDto => ({
  id: a.id,
  contractorId: a.contractorId,
  contractorName: a.contractorName,
  projectId: a.projectId,
  scope: a.scope,
  agreedCost: a.agreedCost,
  invoicedAmount: roundMoney(a.invoicedAmount),
  remainingCost: roundMoney(a.agreedCost - a.invoicedAmount),
  status: a.status,
  percentComplete: a.percentComplete,
  startDate: a.startDate ? a.startDate.toISOString() : null,
  endDate: a.endDate ? a.endDate.toISOString() : null,
  createdAt: a.createdAt.toISOString(),
});

export const toProgressDto = (p: Progress): ProgressDto => ({
  id: p.id,
  assignmentId: p.assignmentId,
  contractorId: p.contractorId,
  projectId: p.projectId,
  percentComplete: p.percentComplete,
  notes: p.notes,
  createdAt: p.createdAt.toISOString(),
});
