import { TenantRepository } from '../../common/tenant-repository';
import { AuditLogModel } from './audit.schema';
import type { AuditLogDoc } from './audit.schema';

export type AuditLog = AuditLogDoc & { id: string };

/** Insert and read only: this repository deliberately offers no update or delete. */
export class AuditRepository extends TenantRepository<AuditLogDoc> {
  constructor() {
    super(AuditLogModel);
  }
}
