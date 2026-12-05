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
    materialId: objectIdSchema,
    quantity: z.number().int().min(1).max(100_000_000),
    note: z.string().trim().max(500).default(''),
  })
  .strict();
export type CreateMaterialRequestInput = z.infer<typeof createMaterialRequestSchema>;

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
