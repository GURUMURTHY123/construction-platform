import { z } from 'zod';
import { paginationQuerySchema } from './common';
import { ACCESS_LEVELS, MODULES } from './rbac';
import type { PermissionMap } from './rbac';

/** Partial map: modules not mentioned default to NONE. */
const permissionsInputSchema = z.record(z.enum(MODULES), z.enum(ACCESS_LEVELS));

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  permissions: permissionsInputSchema,
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    permissions: permissionsInputSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

export const listRolesQuerySchema = paginationQuerySchema;

export interface RoleDto {
  id: string;
  key: string;
  name: string;
  isSystem: boolean;
  permissions: PermissionMap;
}
