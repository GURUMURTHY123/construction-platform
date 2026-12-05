import type { EventBus } from '../../common/events';
import type { UserRepository } from '../users/users.repository';
import { AUDIT_DESCRIPTORS } from './audit-descriptors';
import type { AuditRepository } from './audit.repository';

/** Writes one audit row for every event that has a descriptor. */
export function registerAuditSubscriber(
  bus: EventBus,
  audit: AuditRepository,
  users: UserRepository,
  descriptors = AUDIT_DESCRIPTORS,
): () => void {
  return bus.subscribe('*', async (event) => {
    const descriptor = descriptors[event.type];
    if (!descriptor || descriptor.include?.(event) === false) return;
    const actor = event.actorId ? await users.findByIdForAuth(event.actorId) : null;
    await audit.insert(
      { organizationId: event.organizationId },
      {
        actorId: event.actorId,
        actorName: actor?.name ?? 'System',
        action: event.type,
        resourceType: descriptor.resourceType,
        resourceId: descriptor.resourceId(event),
        projectId: event.projectId ?? null,
        summary: descriptor.summary(event),
        meta: descriptor.meta?.(event) ?? [],
        createdAt: new Date(event.occurredAt),
      },
    );
  });
}
