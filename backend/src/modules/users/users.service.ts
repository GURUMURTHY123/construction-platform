import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { conflict, notFound, unprocessable } from '../../common/errors';
import type { Page, PageRequest } from '../../common/pagination';
import type { PasswordHasher } from '../../common/ports';
import { textFilter } from '../../common/search';
import type { TenantScope } from '../../common/tenancy';
import type { RoleRepository } from '../roles/roles.repository';
import type { User, UserRepository } from './users.repository';

export class UserService {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  list(scope: TenantScope, query: ListUsersQuery, page: PageRequest): Promise<Page<User>> {
    const filter: Record<string, unknown> = { ...textFilter(query.q) };
    if (query.roleKey) filter.roleKey = query.roleKey;
    if (query.isActive) filter.isActive = query.isActive === 'true';
    return this.users.page(scope, filter, page);
  }

  async get(scope: TenantScope, id: string): Promise<User> {
    return this.users.getOrThrow(scope, id, 'User');
  }

  async create(scope: TenantScope, input: CreateUserInput): Promise<User> {
    const role = await this.requireAssignableRole(scope, input.roleId);
    if (await this.users.findByEmailForAuth(input.email)) {
      throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
    }
    try {
      return await this.users.insert(scope, {
        email: input.email,
        name: input.name,
        passwordHash: await this.hasher.hash(input.password),
        roleId: role.id,
        roleKey: role.key,
        contractorId: null,
        isActive: true,
      });
    } catch (error) {
      // Two simultaneous requests can both pass the check above; the unique index decides.
      if ((error as { code?: number }).code === 11000) {
        throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
      }
      throw error;
    }
  }

  async update(
    scope: TenantScope,
    actor: AuthUser,
    id: string,
    input: UpdateUserInput,
  ): Promise<User> {
    const target = await this.get(scope, id);
    const patch: Record<string, unknown> = {};

    if (input.name !== undefined) patch.name = input.name;
    if (input.password !== undefined) patch.passwordHash = await this.hasher.hash(input.password);

    const changesRole = input.roleId !== undefined && input.roleId !== target.roleId;
    const deactivates = input.isActive === false && target.isActive;
    if (changesRole || deactivates) {
      if (target.id === actor.id) {
        throw unprocessable(
          'CANNOT_MODIFY_SELF',
          'You cannot change your own role or deactivate yourself',
        );
      }
      // Only an active admin counts toward "at least one"; an already inactive one can be changed freely.
      if (
        target.isActive &&
        target.roleKey === 'ORG_ADMIN' &&
        (await this.activeAdminCount(scope)) <= 1
      ) {
        throw unprocessable(
          'LAST_ADMIN',
          'The organization must keep at least one active administrator',
        );
      }
    }
    if (changesRole) {
      const role = await this.requireAssignableRole(scope, input.roleId!);
      patch.roleId = role.id;
      patch.roleKey = role.key;
    }
    if (input.isActive !== undefined) patch.isActive = input.isActive;

    const updated = await this.users.updatePlain(scope, id, patch);
    if (!updated) throw notFound('User');
    return updated;
  }

  private activeAdminCount(scope: TenantScope) {
    return this.users.count(scope, { roleKey: 'ORG_ADMIN', isActive: true });
  }

  /** A role must belong to the caller's organization and must never be the platform role. */
  private async requireAssignableRole(scope: TenantScope, roleId: string) {
    const role = await this.roles.findById(scope, roleId);
    if (!role || role.key === 'SUPER_ADMIN') {
      throw unprocessable('INVALID_ROLE', 'That role does not exist in this organization');
    }
    return role;
  }
}
