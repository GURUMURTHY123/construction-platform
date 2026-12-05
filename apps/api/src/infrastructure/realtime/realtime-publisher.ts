import { ORG_ROOM_EVENTS, PROJECT_ROOM_EVENTS } from '@site/contracts';
import type { DomainEvent, EventBus } from '../../core/events';
import { rooms } from './emitter';
import type { RealtimeEmitter } from './emitter';

/**
 * The envelope browsers receive. `payload` is whatever the service published (for tasks, the whole task),
 * so a client can update its cache without refetching.
 */
function toEnvelope(event: DomainEvent) {
  return {
    type: event.type,
    organizationId: event.organizationId,
    projectId: event.projectId ?? null,
    actorId: event.actorId,
    payload: event.payload,
    occurredAt: event.occurredAt,
  };
}

/**
 * Relays domain events to the right rooms:
 *  - project events go to everyone who joined that project's room (team members),
 *  - contractors are never in project rooms; they receive only the events that name their contractor id,
 *  - organization-wide events go to the organization room,
 *  - notifications go to the one user they are for.
 */
export function registerRealtimePublisher(bus: EventBus, emitter: RealtimeEmitter): () => void {
  return bus.subscribe('*', (event) => {
    const envelope = toEnvelope(event);
    const payload = (event.payload ?? {}) as { contractorId?: string | null; userId?: string };

    if ((PROJECT_ROOM_EVENTS as readonly string[]).includes(event.type) && event.projectId) {
      emitter.toRoom(rooms.project(event.projectId), event.type, envelope);
      if (payload.contractorId)
        emitter.toRoom(rooms.contractor(payload.contractorId), event.type, envelope);
    }
    if ((ORG_ROOM_EVENTS as readonly string[]).includes(event.type)) {
      emitter.toRoom(rooms.org(event.organizationId), event.type, envelope);
    }
    if (event.type === 'notification.created' && payload.userId) {
      emitter.toRoom(rooms.user(payload.userId), event.type, envelope);
    }
  });
}
