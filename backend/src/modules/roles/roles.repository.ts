import { TenantRepository } from '../../common/tenant-repository';
import type { TenantScope } from '../../common/tenancy';
import { RoleModel } from './roles.schema';
import type { RoleDoc } from './roles.schema';

export type Role = RoleDoc & { id: string };

export class RoleRepository extends TenantRepository<RoleDoc> {
  constructor() {
    super(RoleModel);
  }

  async deleteForOrganization(scope: TenantScope): Promise<void> {
    await this.model.deleteMany(this.scoped(scope));
  }
}
