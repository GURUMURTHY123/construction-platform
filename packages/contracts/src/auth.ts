import { z } from 'zod';
import type { PermissionMap } from './rbac';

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
