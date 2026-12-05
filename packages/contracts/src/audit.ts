import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  actorId: objectIdSchema.optional(),
  resourceType: z.string().trim().max(40).optional(),
  resourceId: z.string().trim().max(40).optional(),
  projectId: objectIdSchema.optional(),
  action: z.string().trim().max(60).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  projectId: string | null;
  summary: string;
  meta: Array<{ field: string; oldValue: unknown; newValue: unknown }>;
  createdAt: string;
}
