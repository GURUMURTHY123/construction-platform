import type { CreateOrganizationInput, UpdateOrganizationInput } from '@site/shared';
import { conflict, notFound } from '../../common/errors';
import type { Page, PageRequest } from '../../common/pagination';
import type { PasswordHasher } from '../../common/ports';
import type { RoleService } from '../roles/roles.service';
import type { UserRepository } from '../users/users.repository';
import type { Organization, OrganizationRepository } from './organizations.repository';

export class OrganizationService {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly roles: RoleService,
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  list(filter: { status?: string }, page: PageRequest): Promise<Page<Organization>> {
    return this.organizations.page(filter.status ? { status: filter.status } : {}, page);
  }

  async get(id: string): Promise<Organization> {
    const found = await this.organizations.findById(id);
    if (!found) throw notFound('Organization');
    return found;
  }

  /**
   * Creates the organization, its four system roles and its first administrator. MongoDB has no
   * multi-document rollback here, so a failure part-way removes whatever was created.
   */
  async create(
    input: CreateOrganizationInput,
  ): Promise<{ organization: Organization; adminId: string }> {
    if (await this.users.findByEmailForAuth(input.adminEmail)) {
      throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
    }
    let organization: Organization;
    try {
      organization = await this.organizations.insert({
        name: input.name,
        slug: input.slug,
        industry: input.industry,
        headquarters: input.headquarters,
        country: input.country,
        address: input.address,
        status: input.status,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw conflict('SLUG_TAKEN', 'An organization with this slug already exists');
      }
      throw error;
    }
    const scope = { organizationId: organization.id };
    try {
      const roles = await this.roles.provisionDefaults(scope);
      const admin = await this.users.insert(scope, {
        email: input.adminEmail,
        name: input.adminName,
        passwordHash: await this.hasher.hash(input.adminPassword),
        roleId: roles.ORG_ADMIN!.id,
        roleKey: 'ORG_ADMIN',
        contractorId: null,
        isActive: true,
      });
      return { organization, adminId: admin.id };
    } catch (error) {
      await Promise.all([
        this.roles.deleteForOrganization(scope),
        this.users.deleteForOrganization(scope),
      ]);
      await this.organizations.delete(organization.id);
      if ((error as { code?: number }).code === 11000) {
        throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
      }
      throw error;
    }
  }

  async update(id: string, input: UpdateOrganizationInput): Promise<Organization> {
    const updated = await this.organizations.update(id, input);
    if (!updated) throw notFound('Organization');
    return updated;
  }

  /** Used by authentication: a suspended organization's users cannot sign in or refresh. */
  async isActive(id: string): Promise<boolean> {
    return (await this.organizations.findById(id))?.status === 'ACTIVE';
  }
}
