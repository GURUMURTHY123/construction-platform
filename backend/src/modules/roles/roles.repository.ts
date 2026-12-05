import { TenantRepository } from '../../common/tenant-repository';
import { RoleModel } from './roles.schema';
import type { RoleDoc } from './roles.schema';

export type Role = RoleDoc & { id: string };

export class RoleRepository extends TenantRepository<RoleDoc> {
  constructor() {
    super(RoleModel);
  }
}
