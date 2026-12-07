import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';

export const MATERIAL_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'ISSUED',
] as const;
export type MaterialRequestStatus = (typeof MATERIAL_REQUEST_STATUSES)[number];

export const createMaterialRequestSchema = z
  .object({
    projectId: objectIdSchema,
    /** Optional: the task the material is for (it must belong to the project). */
    taskId: objectIdSchema.optional(),
    materialId: objectIdSchema,
    quantity: z.number().int().min(1).max(100_000_000),
    note: z.string().trim().max(500).default(''),
  })
  .strict();
export type CreateMaterialRequestInput = z.infer<typeof createMaterialRequestSchema>;

/** A request made from a task (`POST /tasks/:id/material-requests`): the task decides the project. */
export const createTaskMaterialRequestSchema = createMaterialRequestSchema.omit({
  projectId: true,
  taskId: true,
});
export type CreateTaskMaterialRequestInput = z.infer<typeof createTaskMaterialRequestSchema>;

/** What the material picker of a task shows: enough to choose, no costs. */
export interface MaterialOptionDto {
  id: string;
  sku: string;
  name: string;
  unit: string;
  available: number;
}

export const materialOptionsQuerySchema = z.object({ q: z.string().trim().max(100).optional() });

export const listMaterialRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(MATERIAL_REQUEST_STATUSES).optional(),
  projectId: objectIdSchema.optional(),
  materialId: objectIdSchema.optional(),
  mine: z.enum(['true']).optional(),
});
export type ListMaterialRequestsQuery = z.infer<typeof listMaterialRequestsQuerySchema>;

export interface MaterialRequestDto {
  id: string;
  projectId: string;
  materialId: string;
  /** The task the material is for, when the request was made from a task. */
  taskId: string | null;
  materialName: string;
  materialSku: string;
  quantity: number;
  note: string;
  status: MaterialRequestStatus;
  requestedBy: string;
  requestedByName: string;
  approvalId: string | null;
  createdAt: string;
  decidedAt: string | null;
  issuedAt: string | null;
}
