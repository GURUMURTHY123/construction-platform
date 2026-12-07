import { z } from 'zod';
import { paginationQuerySchema, objectIdSchema } from './common';
import { contractorDetailsSchema } from './contractors';
import { passwordSchema } from './organizations';

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  /** Left out, the API returns a one-time setup link so the person picks their own password. */
  password: passwordSchema.optional(),
  roleId: objectIdSchema,
  /** Required when the role is Contractor: their contractor profile is created and linked too. */
  contractor: contractorDetailsSchema.optional(),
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
  /** False until the person has set a password through their setup link. */
  passwordSet: boolean;
  createdAt: string;
}

/** What creating a user returns; see `ContractorCreatedDto` for `setupToken`. */
export type UserCreatedDto = UserDto & { setupToken: string | null };

/** A fresh one-time setup link for a user (for example when the first one expired). */
export interface SetupLinkDto {
  setupToken: string;
}
