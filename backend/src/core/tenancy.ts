import type { AuthUser } from './context';
import { forbidden } from './errors';

/**
 * The organization a query is allowed to touch. Repositories demand one as their first argument, so a
 * query that forgets the organization cannot be written.
 */
export interface TenantScope {
  readonly organizationId: string;
}

/** Platform users (Super Admin) have no organization and must not reach business data. */
export function scopeOf(user: AuthUser): TenantScope {
  if (!user.organizationId) throw forbidden('This action requires an organization account');
  return { organizationId: user.organizationId };
}
