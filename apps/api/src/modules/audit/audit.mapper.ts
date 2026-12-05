import type { AuditLogDto } from '@site/contracts';
import type { AuditLog } from './audit.repository';

export const toAuditLogDto = (a: AuditLog): AuditLogDto => ({
  id: a.id,
  actorId: a.actorId,
  actorName: a.actorName,
  action: a.action,
  resourceType: a.resourceType,
  resourceId: a.resourceId,
  projectId: a.projectId,
  summary: a.summary,
  meta: a.meta,
  createdAt: a.createdAt.toISOString(),
});
