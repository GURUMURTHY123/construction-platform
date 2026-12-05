import type {
  CreateContractorInput,
  ListContractorsQuery,
  UpdateContractorInput,
} from '@site/shared';
import type { AuthUser } from '../../common/context';
import { diffFields } from '../../common/diff';
import { conflict } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { PasswordHasher } from '../../common/ports';
import { textFilter } from '../../common/search';
import { scopeOf } from '../../common/tenancy';
import type { RoleRepository } from '../roles/roles.repository';
import type { UserRepository } from '../users/users.repository';
import type { ContractorPolicy } from './contractor-policy';
import { toContractorDto } from './contractors.mapper';
import type { Contractor, ContractorRepository } from './contractors.repository';

export class ContractorService {
  constructor(
    private readonly contractors: ContractorRepository,
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly hasher: PasswordHasher,
    private readonly policy: ContractorPolicy,
    private readonly bus: EventBus,
  ) {}

  /** Staff see every contractor of the organization; a contractor sees only their own profile. */
  list(user: AuthUser, query: ListContractorsQuery, page: PageRequest): Promise<Page<Contractor>> {
    const filter: Record<string, unknown> = { ...textFilter(query.q) };
    if (query.status) filter.status = query.status;
    if (query.trade) filter.trade = query.trade;
    if (this.policy.isContractor(user)) filter._id = user.contractorId ?? '__none__';
    return this.contractors.page(scopeOf(user), filter, page);
  }

  async get(user: AuthUser, id: string): Promise<Contractor> {
    this.policy.assertVisible(user, id);
    return this.contractors.getOrThrow(scopeOf(user), id, 'Contractor');
  }

  /**
   * Creates the profile and, when a password is given, the contractor's login linked to it. If the login
   * cannot be created (the email is taken) the profile is removed again, so nothing half-made remains.
   */
  async create(user: AuthUser, input: CreateContractorInput): Promise<Contractor> {
    const scope = scopeOf(user);
    if (await this.contractors.findOne(scope, { email: input.email })) {
      throw conflict('CONTRACTOR_EMAIL_TAKEN', 'A contractor with this email already exists');
    }
    if (input.loginPassword && (await this.users.findByEmailForAuth(input.email))) {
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
        createdBy: user.id,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw conflict('CONTRACTOR_EMAIL_TAKEN', 'A contractor with this email already exists');
      }
      throw error;
    }

    if (input.loginPassword) {
      try {
        contractor = await this.createLogin(scope, contractor, input.loginPassword);
      } catch (error) {
        await this.contractors.deleteById(scope, contractor.id);
        if ((error as { code?: number }).code === 11000) {
          throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
        }
        throw error;
      }
    }
    return contractor;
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

  private async createLogin(
    scope: { organizationId: string },
    contractor: Contractor,
    password: string,
  ): Promise<Contractor> {
    const role = await this.roles.findOne(scope, { key: 'CONTRACTOR' });
    const login = await this.users.insert(scope, {
      email: contractor.email,
      name: contractor.name,
      passwordHash: await this.hasher.hash(password),
      roleId: role?.id ?? null,
      roleKey: 'CONTRACTOR',
      contractorId: contractor.id,
      isActive: true,
    });
    return (
      (await this.contractors.updatePlain(scope, contractor.id, { userId: login.id })) ?? contractor
    );
  }
}
