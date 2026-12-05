import type { EventType } from '@site/contracts';

export interface DomainEvent<P = unknown> {
  type: EventType;
  organizationId: string;
  actorId: string | null;
  projectId?: string;
  payload: P;
  occurredAt: string;
}

/**
 * Services announce what happened; other parts of the system (realtime, audit, notifications) react.
 * Adding a side effect never edits the service that caused it.
 */
export interface EventBus {
  publish(event: Omit<DomainEvent, 'occurredAt'>): Promise<void>;
  subscribe(
    type: EventType | '*',
    handler: (event: DomainEvent) => Promise<void> | void,
  ): () => void;
}
