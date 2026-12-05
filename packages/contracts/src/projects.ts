import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, roundMoney } from './common';

export const PROJECT_STATUSES = [
  'PLANNING',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** Which status a project may move to from each status. COMPLETED and CANCELLED are final. */
export const PROJECT_TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  PLANNING: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
  ON_HOLD: ['ACTIVE', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const PROJECT_ROLES = ['MANAGER', 'ENGINEER'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

const moneySchema = z.number().min(0).max(1_000_000_000_000).transform(roundMoney);
const dateSchema = z.coerce.date();

const locationSchema = z.object({
  address: z.string().trim().min(2).max(200),
  city: z.string().trim().min(2).max(80),
});

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    description: z.string().trim().max(2000).default(''),
    location: locationSchema,
    budget: moneySchema,
    startDate: dateSchema,
    expectedEndDate: dateSchema,
    team: z
      .array(z.object({ userId: objectIdSchema, projectRole: z.enum(PROJECT_ROLES) }))
      .max(100)
      .default([]),
  })
  .refine((v) => v.expectedEndDate >= v.startDate, {
    message: 'expectedEndDate must be on or after startDate',
    path: ['expectedEndDate'],
  });
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    version: z.number().int().min(0),
    name: z.string().trim().min(3).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    location: locationSchema.optional(),
    budget: moneySchema.optional(),
    startDate: dateSchema.optional(),
    expectedEndDate: dateSchema.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
  })
  .refine((v) => Object.keys(v).length > 1, 'Nothing to update');
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const setTeamSchema = z.object({
  version: z.number().int().min(0),
  team: z
    .array(z.object({ userId: objectIdSchema, projectRole: z.enum(PROJECT_ROLES) }))
    .max(100)
    .refine(
      (t) => new Set(t.map((m) => m.userId)).size === t.length,
      'A user can appear only once',
    ),
});
export type SetTeamInput = z.infer<typeof setTeamSchema>;

export const listProjectsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PROJECT_STATUSES).optional(),
  city: z.string().trim().max(80).optional(),
});
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

// ---- phases and milestones

export const MILESTONE_STATUSES = ['PENDING', 'READY_FOR_REVIEW', 'COMPLETED'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const createPhaseSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    startDate: dateSchema,
    endDate: dateSchema,
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });
export type CreatePhaseInput = z.infer<typeof createPhaseSchema>;

export const updatePhaseSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    startDate: dateSchema.optional(),
    endDate: dateSchema.optional(),
    order: z.number().int().min(1).max(1000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdatePhaseInput = z.infer<typeof updatePhaseSchema>;

export const createMilestoneSchema = z.object({
  phaseId: objectIdSchema,
  name: z.string().trim().min(2).max(120),
  dueDate: dateSchema,
});
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;

export const updateMilestoneSchema = z
  .object({
    phaseId: objectIdSchema.optional(),
    name: z.string().trim().min(2).max(120).optional(),
    dueDate: dateSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;

export interface ProjectDto {
  id: string;
  code: string;
  name: string;
  description: string;
  location: { address: string; city: string };
  /** Omitted for callers without budget access. */
  budget?: number;
  startDate: string;
  expectedEndDate: string;
  status: ProjectStatus;
  team: Array<{ userId: string; projectRole: ProjectRole }>;
  version: number;
  createdAt: string;
}

export interface PhaseDto {
  id: string;
  projectId: string;
  name: string;
  order: number;
  startDate: string;
  endDate: string;
}

export interface MilestoneDto {
  id: string;
  projectId: string;
  phaseId: string;
  name: string;
  dueDate: string;
  status: MilestoneStatus;
  completedAt: string | null;
}
