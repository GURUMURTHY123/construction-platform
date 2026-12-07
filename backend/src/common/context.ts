import type { Request } from 'express';
import type { PermissionMap } from '@site/shared';
import { unauthorized } from './errors';

/** The authenticated caller, resolved from the access token on every request. */
export interface AuthUser {
  id: string;
  name: string;
  /** null only for platform users (Super Admin). */
  organizationId: string | null;
  roleId: string | null;
  roleKey: string;
  permissions: PermissionMap;
  /** Set for users who log in as a contractor; links them to a contractor profile. */
  contractorId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      requestId: string;
    }
  }
}

export function requireUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

export function isContractor(user: AuthUser): boolean {
  return user.contractorId !== null || user.roleKey === 'CONTRACTOR';
}
