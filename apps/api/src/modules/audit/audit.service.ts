import type { ListAuditLogsQuery } from '@site/contracts';
import type { AuthUser } from '../../core/context';
import type { Page, PageRequest } from '../../core/pagination';
import { scopeOf } from '../../core/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { AuditLog, AuditRepository } from './audit.repository';

export class AuditService {
  constructor(
    private readonly audit: AuditRepository,
    private readonly access: ProjectAccess,
  ) {}

  /**
   * Organization admins see the whole trail. Everyone else with audit access sees only entries about
   * projects they belong to (entries about nothing in particular are admin-only).
   */
  async list(
    user: AuthUser,
    query: ListAuditLogsQuery,
    page: PageRequest,
  ): Promise<Page<AuditLog>> {
    const conditions: object[] = [];
    const ids = await this.access.accessibleProjectIds(user);
    if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    }
    if (query.actorId) conditions.push({ actorId: query.actorId });
    if (query.resourceType) conditions.push({ resourceType: query.resourceType });
    if (query.resourceId) conditions.push({ resourceId: query.resourceId });
    if (query.action) conditions.push({ action: query.action });
    if (query.from || query.to) {
      conditions.push({
        createdAt: {
          ...(query.from ? { $gte: query.from } : {}),
          ...(query.to ? { $lte: query.to } : {}),
        },
      });
    }
    return this.audit.page(scopeOf(user), conditions.length ? { $and: conditions } : {}, page);
  }
}
