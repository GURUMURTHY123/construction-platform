import { randomBytes } from 'node:crypto';
import { MODULES, ROLE_KEYS, ROLE_LABELS, SYSTEM_ROLE_PERMISSIONS } from '@site/shared';
import type { CreateRoleInput, PermissionMap, RoleKey, UpdateRoleInput } from '@site/shared';
import { conflict, unprocessable } from '../../common/errors';
import type { Page, PageRequest } from '../../common/pagination';
import type { TenantScope } from '../../common/tenancy';
import type { UserRepository } from '../users/users.repository';
import type { Role, RoleRepository } from './roles.repository';

const ORG_ROLE_KEYS = ROLE_KEYS.filter(
  (k): k is Exclude<RoleKey, 'SUPER_ADMIN'> => k !== 'SUPER_ADMIN',
);

/** Fills in NONE for unmentioned modules and forces platform-only modules to NONE. */
export function normalizePermissions(input: Partial<PermissionMap>): PermissionMap {
  const full = Object.fromEntries(MODULES.map((m) => [m, input[m] ?? 'NONE'])) as PermissionMap;
  full.organizations = 'NONE'; // organizations are managed by the platform only
  return full;
}

export class RoleService {
  constructor(
    private readonly roles: RoleRepository,
    private readonly users: UserRepository,
  ) {}

  /** Creates the four system roles of a new organization from the default matrix. */
  async provisionDefaults(scope: TenantScope): Promise<Record<string, Role>> {
    const created: Record<string, Role> = {};
    for (const key of ORG_ROLE_KEYS) {
      created[key] = await this.roles.insert(scope, {
        key,
        name: ROLE_LABELS[key],
        isSystem: true,
        permissions: SYSTEM_ROLE_PERMISSIONS[key],
      });
    }
    return created;
  }

  list(scope: TenantScope, page: PageRequest): Promise<Page<Role>> {
    return this.roles.page(scope, {}, page);
  }

  get(scope: TenantScope, id: string): Promise<Role> {
    return this.roles.getOrThrow(scope, id, 'Role');
  }

  async create(scope: TenantScope, input: CreateRoleInput): Promise<Role> {
    await this.assertNameFree(scope, input.name);
    return this.roles.insert(scope, {
      key: `CUSTOM_${randomBytes(4).toString('hex').toUpperCase()}`,
      name: input.name,
      isSystem: false,
      permissions: normalizePermissions(input.permissions),
    });
  }

  async update(scope: TenantScope, id: string, input: UpdateRoleInput): Promise<Role> {
    const role = await this.get(scope, id);
    if (role.key === 'ORG_ADMIN') {
      throw unprocessable('ROLE_LOCKED', 'The Organization Admin role cannot be edited');
    }
    if (input.name !== undefined && input.name !== role.name) {
      if (role.isSystem) throw unprocessable('ROLE_LOCKED', 'System roles cannot be renamed');
      await this.assertNameFree(scope, input.name, role.id);
    }
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.permissions !== undefined) {
      // Edits replace the whole map so the stored role always lists every module.
      patch.permissions = normalizePermissions({ ...role.permissions, ...input.permissions });
    }
    await this.roles.updatePlain(scope, id, patch);
    return this.get(scope, id);
  }

  async remove(scope: TenantScope, id: string): Promise<void> {
    const role = await this.get(scope, id);
    if (role.isSystem) throw unprocessable('ROLE_LOCKED', 'System roles cannot be deleted');
    if ((await this.users.count(scope, { roleId: role.id })) > 0) {
      throw conflict('ROLE_IN_USE', 'Reassign the users with this role before deleting it');
    }
    await this.roles.deleteById(scope, id);
  }

  async deleteForOrganization(scope: TenantScope): Promise<void> {
    await this.roles.deleteForOrganization(scope);
  }

  private async assertNameFree(scope: TenantScope, name: string, exceptId?: string) {
    const existing = await this.roles.findOne(scope, {
      name: new RegExp(`^${escapeForRegex(name)}$`, 'i'),
    });
    if (existing && existing.id !== exceptId) {
      throw conflict('ROLE_NAME_TAKEN', 'A role with this name already exists');
    }
  }
}

const escapeForRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
