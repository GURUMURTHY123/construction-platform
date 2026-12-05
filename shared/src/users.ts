import { z } from 'zod';
import { paginationQuerySchema, objectIdSchema } from './common';
import { passwordSchema } from './organizations';

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: passwordSchema,
  roleId: objectIdSchema,
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    roleId: objectIdSchema.optional(),
    isActive: z.boolean().optional(),
    password: passwordSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  roleKey: z.string().max(60).optional(),
  isActive: z.enum(['true', 'false']).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export interface UserDto {
  id: string;
  name: string;
  email: string;
  roleId: string | null;
  roleKey: string;
  isActive: boolean;
  contractorId: string | null;
  createdAt: string;
}
