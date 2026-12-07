import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, roundMoney } from './common';
import { passwordSchema } from './organizations';

export const CONTRACTOR_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type ContractorStatus = (typeof CONTRACTOR_STATUSES)[number];

export const ASSIGNMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'CANCELLED'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

const phoneSchema = z
  .string()
  .trim()
  .min(6)
  .max(20)
  .regex(/^[0-9+()\- ]+$/, 'Digits, spaces and + ( ) - only');

/**
 * The profile details of a contractor. Company is optional (an organization's own in-house crew has no
 * separate company); a phone number is required, because site work needs a way to reach them.
 */
export const contractorDetailsSchema = z.object({
  trade: z.string().trim().min(2).max(60),
  company: z.string().trim().max(120).default(''),
  phone: phoneSchema,
});

export type ContractorDetails = z.infer<typeof contractorDetailsSchema>;

export const createContractorSchema = contractorDetailsSchema
  .extend({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().email().max(254),
    /** Also create a login for the contractor (their email is the username). */
    createLogin: z.boolean().optional(),
    /** The login's password. Left out with `createLogin`, the API returns a one-time setup link instead. */
    loginPassword: passwordSchema.optional(),
  })
  .strict();
export type CreateContractorInput = z.infer<typeof createContractorSchema>;

export const updateContractorSchema = z
  .object({
    version: z.number().int().min(0),
    name: z.string().trim().min(2).max(100).optional(),
    company: z.string().trim().max(120).optional(),
    trade: z.string().trim().min(2).max(60).optional(),
    phone: phoneSchema.optional(),
    status: z.enum(CONTRACTOR_STATUSES).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 1, 'Nothing to update');
export type UpdateContractorInput = z.infer<typeof updateContractorSchema>;

/** Gives an existing contractor a login. Without a password the API returns a one-time setup link. */
export const giveContractorLoginSchema = z.object({ password: passwordSchema.optional() }).strict();
export type GiveContractorLoginInput = z.infer<typeof giveContractorLoginSchema>;

export const listContractorsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(CONTRACTOR_STATUSES).optional(),
  trade: z.string().trim().max(60).optional(),
});
export type ListContractorsQuery = z.infer<typeof listContractorsQuerySchema>;

const money = z.number().positive().max(1_000_000_000).transform(roundMoney);

export const createAssignmentSchema = z
  .object({
    projectId: objectIdSchema,
    scope: z.string().trim().min(3).max(300),
    agreedCost: money,
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
  })
  .strict()
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export const updateAssignmentSchema = z
  .object({
    agreedCost: money.optional(),
    status: z.enum(ASSIGNMENT_STATUSES).optional(),
    endDate: z.coerce.date().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;

export const listAssignmentsQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  contractorId: objectIdSchema.optional(),
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
});
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;

export const submitProgressSchema = z
  .object({
    percentComplete: z.number().int().min(0).max(100),
    notes: z.string().trim().min(3).max(1000),
  })
  .strict();
export type SubmitProgressInput = z.infer<typeof submitProgressSchema>;

export interface ContractorDto {
  id: string;
  name: string;
  company: string;
  trade: string;
  email: string;
  phone: string;
  status: ContractorStatus;
  hasLogin: boolean;
  version: number;
  createdAt: string;
}

/**
 * What creating an account returns. `setupToken` is set when no password was chosen: the person opens
 * `/setup-password?token=…` (valid 7 days, works once) and picks their own password.
 */
export type ContractorCreatedDto = ContractorDto & { setupToken: string | null };

export interface AssignmentDto {
  id: string;
  contractorId: string;
  contractorName: string;
  projectId: string;
  scope: string;
  agreedCost: number;
  /** Total of this assignment's invoices that are not rejected. */
  invoicedAmount: number;
  remainingCost: number;
  status: AssignmentStatus;
  percentComplete: number;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

export interface ProgressDto {
  id: string;
  assignmentId: string;
  contractorId: string;
  projectId: string;
  percentComplete: number;
  notes: string;
  createdAt: string;
}
