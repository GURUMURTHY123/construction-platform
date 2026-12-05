import type { RoleDto } from '@site/contracts';
import type { Role } from './roles.repository';

export const toRoleDto = (r: Role): RoleDto => ({
  id: r.id,
  key: r.key,
  name: r.name,
  isSystem: r.isSystem,
  permissions: r.permissions,
});
