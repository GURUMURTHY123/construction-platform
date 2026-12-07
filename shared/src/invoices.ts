import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema, roundMoney } from './common';

export const INVOICE_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const money = z.number().positive().max(1_000_000_000).transform(roundMoney);

export const createInvoiceSchema = z
  .object({
    assignmentId: objectIdSchema,
    /** Optional: the task this invoice bills for (one of the contractor's tasks in that project). */
    taskId: objectIdSchema.optional(),
    amount: money,
    description: z.string().trim().min(3).max(500),
  })
  .strict();
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const updateInvoiceSchema = z
  .object({
    version: z.number().int().min(0),
    amount: money.optional(),
    description: z.string().trim().min(3).max(500).optional(),
    /** A task id to link, or null to unlink. */
    taskId: objectIdSchema.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 1, 'Nothing to update');
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;

export const listInvoicesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INVOICE_STATUSES).optional(),
  projectId: objectIdSchema.optional(),
  taskId: objectIdSchema.optional(),
  contractorId: objectIdSchema.optional(),
  assignmentId: objectIdSchema.optional(),
});
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;

/** Filters for the per-status totals; the same ones the list accepts, minus status and paging. */
export const invoiceSummaryQuerySchema = z.object({
  projectId: objectIdSchema.optional(),
  contractorId: objectIdSchema.optional(),
});
export type InvoiceSummaryQuery = z.infer<typeof invoiceSummaryQuerySchema>;

/** `GET /invoices/summary`: how many invoices are in each status and what they add up to. */
export type InvoiceSummaryDto = Record<InvoiceStatus, { count: number; total: number }>;

export interface InvoiceDto {
  id: string;
  number: string;
  projectId: string;
  contractorId: string;
  contractorName: string;
  assignmentId: string;
  /** The task this invoice bills for, if any (its title is kept for display). */
  taskId: string | null;
  taskTitle: string | null;
  amount: number;
  description: string;
  status: InvoiceStatus;
  approvalId: string | null;
  rejectionReason: string;
  submittedAt: string | null;
  paidAt: string | null;
  version: number;
  createdAt: string;
}
