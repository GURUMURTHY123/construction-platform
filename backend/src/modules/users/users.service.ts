import type {
  ContractorDetails,
  CreateUserInput,
  ListUsersQuery,
  UpdateUserInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { conflict, notFound, unprocessable } from '../../common/errors';
import type { Page, PageRequest } from '../../common/pagination';
import type { PasswordHasher } from '../../common/ports';
import { containsFilter } from '../../common/search';
import { scopeOf, type TenantScope } from '../../common/tenancy';
import type { PasswordSetup } from '../auth/password-setup';
import type { RoleRepository } from '../roles/roles.repository';
import type { User, UserRepository } from './users.repository';

/**
 * What the users module needs from the contractors module: create a contractor profile together with
 * its linked login. An interface, so the users module does not depend on the contractors module.
 */
export interface ContractorAccounts {
  createWithLogin(
    actor: AuthUser,
    input: ContractorDetails & { name: string; email: string; password?: string },
  ): Promise<{ userId: string; setupToken: string | null }>;
}

export class UserService {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly hasher: PasswordHasher,
    private readonly passwordSetup: PasswordSetup,
    private readonly contractorAccounts: ContractorAccounts,
  ) {}

  list(scope: TenantScope, query: ListUsersQuery, page: PageRequest): Promise<Page<User>> {
    const filter: Record<string, unknown> = {
      ...containsFilter(query.q, ['name', 'email']),
    };
    if (query.roleKey) filter.roleKey = query.roleKey;
    if (query.isActive) filter.isActive = query.isActive === 'true';
    return this.users.page(scope, filter, page);
  }

  async get(scope: TenantScope, id: string): Promise<User> {
    return this.users.getOrThrow(scope, id, 'User');
  }

  /**
   * Creates a user. Without a password, a one-time setup link is returned instead so the person picks
   * their own. A Contractor-role user is created through the contractors module, so their contractor
   * profile is created and linked at the same time (they then appear in the Contractors tab too).
   */
  async create(
    actor: AuthUser,
    input: CreateUserInput,
  ): Promise<{ user: User; setupToken: string | null }> {
    const scope = scopeOf(actor);
    const role = await this.requireAssignableRole(scope, input.roleId);
    if (await this.users.findByEmailForAuth(input.email)) {
      throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
    }

    if (role.key === 'CONTRACTOR') {
      if (!input.contractor) {
        throw unprocessable('CONTRACTOR_DETAILS_REQUIRED', 'Give the contractor a trade', {
          field: 'contractor.trade',
        });
      }
      const created = await this.contractorAccounts.createWithLogin(actor, {
        ...input.contractor,
        name: input.name,
        email: input.email,
        password: input.password,
      });
      return { user: await this.get(scope, created.userId), setupToken: created.setupToken };
    }

    let user: User;
    try {
      user = await this.users.insert(scope, {
        email: input.email,
        name: input.name,
        passwordHash: input.password ? await this.hasher.hash(input.password) : null,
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
    const setupToken = input.password ? null : await this.passwordSetup.issue(scope, user.id);
    return { user, setupToken };
  }

  /** A fresh one-time setup link (the earlier one stops working). Also works as an admin password reset. */
  async newSetupLink(scope: TenantScope, id: string): Promise<string> {
    const user = await this.get(scope, id);
    if (!user.isActive) {
      throw unprocessable('USER_INACTIVE', 'Reactivate the user before sending a setup link');
    }
    return this.passwordSetup.issue(scope, id);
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
      // A contractor login is tied to its contractor profile, so it cannot become staff, and a staff
      // account cannot become a contractor without a profile.
      if ((role.key === 'CONTRACTOR') !== (target.roleKey === 'CONTRACTOR')) {
        throw unprocessable(
          'CONTRACTOR_ROLE_FIXED',
          'Contractor logins are created and managed from the Contractors tab',
        );
      }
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
