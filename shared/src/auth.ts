import { z } from 'zod';
import { passwordSchema } from './organizations';
import type { PermissionMap } from './rbac';

/** Redeems a one-time setup link: the token from the link plus the password the person chose. */
export const setupPasswordSchema = z
  .object({ token: z.string().min(20).max(200), password: passwordSchema })
  .strict();
export type SetupPasswordInput = z.infer<typeof setupPasswordSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(500) });
export type RefreshInput = z.infer<typeof refreshSchema>;

/** The caller as the browser sees them. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  organizationId: string | null;
  roleKey: string;
  permissions: PermissionMap;
  contractorId: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}
