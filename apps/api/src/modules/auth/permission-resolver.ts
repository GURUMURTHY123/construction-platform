import { MODULES, SYSTEM_ROLE_PERMISSIONS } from '@site/contracts';
import type { PermissionMap } from '@site/contracts';
import type { AuthUser } from '../../core/context';
import type { RoleRepository } from '../roles/roles.repository';
import type { User } from '../users/users.repository';

const NO_ACCESS = Object.fromEntries(MODULES.map((m) => [m, 'NONE'])) as PermissionMap;

/**
 * Turns a stored user into the caller identity used for one session: reads the user's role (data, per
 * organization) and resolves it to permissions. A missing role fails closed to no access.
 */
export class PermissionResolver {
  constructor(private readonly roles: RoleRepository) {}

  async resolve(user: User): Promise<AuthUser> {
    return {
      id: user.id,
      name: user.name,
      organizationId: user.organizationId,
      roleId: user.roleId,
      roleKey: user.roleKey,
      permissions: await this.permissionsFor(user),
      contractorId: user.contractorId,
    };
  }

  private async permissionsFor(user: User): Promise<PermissionMap> {
    if (user.roleKey === 'SUPER_ADMIN' && !user.organizationId) {
      return SYSTEM_ROLE_PERMISSIONS.SUPER_ADMIN;
    }
    if (!user.organizationId || !user.roleId) return NO_ACCESS;
    const role = await this.roles.findById({ organizationId: user.organizationId }, user.roleId);
    return role ? { ...NO_ACCESS, ...role.permissions } : NO_ACCESS;
  }
}
