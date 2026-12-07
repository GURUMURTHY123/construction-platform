import type {
  ContractorDetails,
  CreateContractorInput,
  ListContractorsQuery,
  UpdateContractorInput,
} from '@site/shared';
import { isContractor, type AuthUser } from '../../common/context';
import { diffFields } from '../../common/diff';
import { conflict, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { PasswordHasher } from '../../common/ports';
import { containsFilter } from '../../common/search';
import { scopeOf, type TenantScope } from '../../common/tenancy';
import type { PasswordSetup } from '../auth/password-setup';
import type { RoleRepository } from '../roles/roles.repository';
import type { UserRepository } from '../users/users.repository';
import type { ContractorPolicy } from './contractor-policy';
import { toContractorDto } from './contractors.mapper';
import type { Contractor, ContractorRepository } from './contractors.repository';

/** A created (or newly login-enabled) contractor, plus the setup link token when no password was set. */
export interface CreatedContractor {
  contractor: Contractor;
  setupToken: string | null;
}

export class ContractorService {
  constructor(
    private readonly contractors: ContractorRepository,
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly hasher: PasswordHasher,
    private readonly passwordSetup: PasswordSetup,
    private readonly policy: ContractorPolicy,
    private readonly bus: EventBus,
  ) {}

  /** Staff see every contractor of the organization; a contractor sees only their own profile. */
  list(user: AuthUser, query: ListContractorsQuery, page: PageRequest): Promise<Page<Contractor>> {
    const filter: Record<string, unknown> = {
      ...containsFilter(query.q, ['name', 'company', 'trade', 'email']),
    };
    if (query.status) filter.status = query.status;
    if (query.trade) filter.trade = query.trade;
    if (isContractor(user)) filter._id = user.contractorId ?? '__none__';
    return this.contractors.page(scopeOf(user), filter, page);
  }

  async get(user: AuthUser, id: string): Promise<Contractor> {
    this.policy.assertVisible(user, id);
    return this.contractors.getOrThrow(scopeOf(user), id, 'Contractor');
  }

  /**
   * Creates the profile and, when asked, the contractor's login linked to it (with the given password,
   * or with a one-time setup link when none is given). If the login cannot be created the profile is
   * removed again, so nothing half-made remains.
   */
  async create(user: AuthUser, input: CreateContractorInput): Promise<CreatedContractor> {
    const wantsLogin = input.createLogin === true || input.loginPassword !== undefined;
    return this.createProfileAndLogin(scopeOf(user), user.id, input, wantsLogin);
  }

  /**
   * The Users tab creating a person with the Contractor role: the same profile + linked login as the
   * Contractors tab, so a contractor login can never exist without its profile.
   */
  async createWithLogin(
    actor: AuthUser,
    input: ContractorDetails & { name: string; email: string; password?: string },
  ): Promise<{ userId: string; setupToken: string | null }> {
    const created = await this.createProfileAndLogin(
      scopeOf(actor),
      actor.id,
      { ...input, loginPassword: input.password },
      true,
    );
    return { userId: created.contractor.userId!, setupToken: created.setupToken };
  }

  /** Gives an existing contractor a login (password now, or a setup link when none is given). */
  async giveLogin(user: AuthUser, id: string, password?: string): Promise<CreatedContractor> {
    this.policy.assertNotContractor(user);
    const scope = scopeOf(user);
    const contractor = await this.contractors.getOrThrow(scope, id, 'Contractor');
    if (contractor.userId) {
      throw conflict('LOGIN_EXISTS', 'This contractor already has a login');
    }
    if (contractor.status !== 'ACTIVE') {
      throw unprocessable('CONTRACTOR_INACTIVE', 'Reactivate the contractor before giving a login');
    }
    if (await this.users.findByEmailForAuth(contractor.email)) {
      throw conflict('EMAIL_TAKEN', `Another user already signs in with ${contractor.email}`);
    }
    return this.attachLogin(scope, contractor, password ?? null);
  }

  async update(user: AuthUser, id: string, input: UpdateContractorInput): Promise<Contractor> {
    const scope = scopeOf(user);
    const current = await this.contractors.getOrThrow(scope, id, 'Contractor');
    const { version, ...patch } = input;
    const updated = await this.contractors.updateVersionedOrThrow(
      scope,
      id,
      version,
      patch,
      'Contractor',
      (c) => toContractorDto(c),
    );

    // Deactivating a contractor also switches off their login (and reactivating restores it).
    if (input.status && updated.userId) {
      await this.users.updatePlain(scope, updated.userId, { isActive: input.status === 'ACTIVE' });
    }
    await this.bus.publish({
      type: 'contractor.assigned',
      organizationId: scope.organizationId,
      actorId: user.id,
      payload: {
        contractor: toContractorDto(updated),
        contractorId: updated.id,
        changes: diffFields(current, updated, ['name', 'company', 'trade', 'phone', 'status']),
        kind: 'PROFILE_UPDATED',
      },
    });
    return updated;
  }

  private async createProfileAndLogin(
    scope: TenantScope,
    createdBy: string,
    input: ContractorDetails & { name: string; email: string; loginPassword?: string },
    wantsLogin: boolean,
  ): Promise<CreatedContractor> {
    if (await this.contractors.findOne(scope, { email: input.email })) {
      throw conflict('CONTRACTOR_EMAIL_TAKEN', 'A contractor with this email already exists');
    }
    if (wantsLogin && (await this.users.findByEmailForAuth(input.email))) {
      throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
    }

    let contractor: Contractor;
    try {
      contractor = await this.contractors.insert(scope, {
        name: input.name,
        company: input.company,
        trade: input.trade,
        email: input.email,
        phone: input.phone,
        status: 'ACTIVE',
        userId: null,
        version: 0,
        createdBy,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw conflict('CONTRACTOR_EMAIL_TAKEN', 'A contractor with this email already exists');
      }
      throw error;
    }
    if (!wantsLogin) return { contractor, setupToken: null };

    try {
      return await this.attachLogin(scope, contractor, input.loginPassword ?? null);
    } catch (error) {
      await this.contractors.deleteById(scope, contractor.id);
      if ((error as { code?: number }).code === 11000) {
        throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
      }
      throw error;
    }
  }

  /** Creates the login linked to the profile; without a password, issues a one-time setup link. */
  private async attachLogin(
    scope: TenantScope,
    contractor: Contractor,
    password: string | null,
  ): Promise<CreatedContractor> {
    const role = await this.roles.findOne(scope, { key: 'CONTRACTOR' });
    const login = await this.users.insert(scope, {
      email: contractor.email,
      name: contractor.name,
      passwordHash: password ? await this.hasher.hash(password) : null,
      roleId: role?.id ?? null,
      roleKey: 'CONTRACTOR',
      contractorId: contractor.id,
      isActive: true,
    });
    const linked =
      (await this.contractors.updatePlain(scope, contractor.id, { userId: login.id })) ??
      contractor;
    const setupToken = password ? null : await this.passwordSetup.issue(scope, login.id);
    return { contractor: linked, setupToken };
  }
}
