import type { ApprovalStage, ApprovalType, ProjectStatus } from '@site/shared';

/** What happens to a material request in the demo data. */
export type MaterialRequestOutcome =
  | 'ISSUED'
  | 'APPROVED'
  | 'PENDING'
  /** Approved by the first reviewer, waiting for the second (needs a two-stage workflow). */
  | 'PENDING_STAGE_2'
  | 'REJECTED'
  | 'CANCELLED';

/** How far a contractor's invoice gets in the demo data. */
export type InvoiceOutcome =
  'DRAFT' | 'SUBMITTED' | 'AT_SECOND_STAGE' | 'APPROVED' | 'REJECTED' | 'PAID' | 'WITHDRAWN';

/** SMALL stays under the admin-approval threshold, LARGE goes above it (so a second stage is added). */
export type InvoiceSize = 'SMALL' | 'LARGE';

export interface InvoicePlan {
  outcome: InvoiceOutcome;
  size: InvoiceSize;
}

/** What happens to the first milestone of the project's current phase. */
export type MilestoneOutcome = 'COMPLETED' | 'IN_REVIEW' | 'REJECTED' | 'WITHDRAWN' | 'PENDING';

/** How much of its budget a project has spent: drives the manual expenses added at the end. */
export type BudgetProfile = 'OVER' | 'NEAR' | 'COMFORTABLE' | 'NONE';

export type ProjectKind = 'BUILDING' | 'INFRASTRUCTURE' | 'INDUSTRIAL' | 'RENOVATION';

export type SeedProjectStatus = Extract<
  ProjectStatus,
  'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED'
>;

export interface ProjectSeed {
  name: string;
  description: string;
  address: string;
  city: string;
  budget: number;
  kind: ProjectKind;
  status: SeedProjectStatus;
  /** Days between today and the project start (negative = started in the past). */
  startOffsetDays: number;
  /** Length in days of each phase, one entry per phase of the project's kind. */
  phaseDays: number[];
  /** Indexes into the organization's project managers / site engineers. */
  managers: number[];
  engineers: number[];
  budgetProfile: BudgetProfile;
  firstMilestoneOutcome: MilestoneOutcome;
  materialRequests: MaterialRequestOutcome[];
  invoices: InvoicePlan[];
}

export interface ContractorSeed {
  name: string;
  company: string;
  trade: string;
  /** Contractors without a login are created without a password. */
  email?: string;
  hasLogin: boolean;
  /** Deactivated once their assignments exist (an inactive contractor cannot get new work). */
  inactive: boolean;
}

export interface WorkflowSeed {
  type: ApprovalType;
  stages: ApprovalStage[];
}

export interface OrganizationSeed {
  slug: string;
  name: string;
  industry: string;
  headquarters: string;
  country: string;
  address: string;
  adminName: string;
  projectManagers: [string, string];
  siteEngineers: [string, string];
  suppliers: string[];
  /** The first two contractors get the logins contractor@ and contractor2@. */
  contractors: ContractorSeed[];
  workflows: WorkflowSeed[];
  projects: ProjectSeed[];
}

export interface TaskTemplate {
  title: string;
  /** The contractor trade that would do this work; null for general site tasks. */
  trade: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  /** General tasks are not tied to a milestone. */
  unlinked?: boolean;
}

export interface PhaseTemplate {
  name: string;
  milestones: string[];
  tasks: TaskTemplate[];
}
