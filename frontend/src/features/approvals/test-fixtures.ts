import type { ApprovalDto, WorkflowDto } from '@site/shared';
import { IDS } from '@/features/inventory/test-fixtures';

export function makeApproval(overrides: Partial<ApprovalDto> = {}): ApprovalDto {
  return {
    id: IDS.approval,
    type: 'MATERIAL_REQUEST',
    subjectId: IDS.request,
    projectId: IDS.project,
    title: '25 x Portland cement 50 kg for PRJ-001',
    description: 'Needed for the slab pour',
    amount: null,
    status: 'PENDING',
    stages: [{ label: 'Project Manager review', approverRoles: ['PROJECT_MANAGER'] }],
    currentStage: 0,
    requestedBy: IDS.otherUser,
    requestedByName: 'Ravi Kumar',
    history: [
      {
        stage: 0,
        stageLabel: 'Project Manager review',
        action: 'REQUESTED',
        actorId: IDS.otherUser,
        actorName: 'Ravi Kumar',
        comment: '',
        at: '2026-12-01T09:00:00.000Z',
      },
    ],
    version: 0,
    createdAt: '2026-12-01T09:00:00.000Z',
    decidedAt: null,
    ...overrides,
  };
}

/** An invoice that must pass the Project Manager and then the Organization Admin. */
export function makeTwoStageApproval(overrides: Partial<ApprovalDto> = {}): ApprovalDto {
  return makeApproval({
    id: '64b0000000000000000000f2',
    type: 'CONTRACTOR_INVOICE',
    title: 'Invoice INV-204 from Sharma Electricals',
    description: '',
    amount: 125000,
    stages: [
      { label: 'Project Manager review', approverRoles: ['PROJECT_MANAGER'] },
      { label: 'Organization Admin sign-off', approverRoles: ['ORG_ADMIN'] },
    ],
    currentStage: 1,
    history: [
      {
        stage: 0,
        stageLabel: 'Project Manager review',
        action: 'REQUESTED',
        actorId: IDS.otherUser,
        actorName: 'Ravi Kumar',
        comment: '',
        at: '2026-12-01T09:00:00.000Z',
      },
      {
        stage: 0,
        stageLabel: 'Project Manager review',
        action: 'APPROVED',
        actorId: '64b0000000000000000000ab',
        actorName: 'Meera Joshi',
        comment: 'Quantities match the site log',
        at: '2026-12-02T11:30:00.000Z',
      },
    ],
    ...overrides,
  });
}

export const WORKFLOWS: WorkflowDto[] = [
  {
    type: 'MATERIAL_REQUEST',
    isDefault: true,
    stages: [{ label: 'Project Manager review', approverRoles: ['PROJECT_MANAGER'] }],
  },
  {
    type: 'CONTRACTOR_INVOICE',
    isDefault: false,
    stages: [
      { label: 'Project Manager review', approverRoles: ['PROJECT_MANAGER'] },
      { label: 'Organization Admin sign-off', approverRoles: ['ORG_ADMIN'] },
    ],
  },
  {
    type: 'MILESTONE_COMPLETION',
    isDefault: true,
    stages: [{ label: 'Project Manager review', approverRoles: ['PROJECT_MANAGER'] }],
  },
];

export const ROLES = [
  { id: 'r1', key: 'ORG_ADMIN', name: 'Organization Admin', isSystem: true },
  { id: 'r2', key: 'PROJECT_MANAGER', name: 'Project Manager', isSystem: true },
  { id: 'r3', key: 'SITE_ENGINEER', name: 'Site Engineer', isSystem: true },
  { id: 'r4', key: 'CONTRACTOR', name: 'Contractor', isSystem: true },
  { id: 'r5', key: 'CUSTOM_AB12CD34', name: 'Safety Officer', isSystem: false },
].map((role) => ({ ...role, permissions: {} }));
