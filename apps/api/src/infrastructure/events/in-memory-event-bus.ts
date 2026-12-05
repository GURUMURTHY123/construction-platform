import type { EventType } from '@site/contracts';
import type { DomainEvent, EventBus } from '../../core/events';

type Handler = (event: DomainEvent) => Promise<void> | void;

/**
 * In-process event bus. Handlers run one after another; a handler that throws is logged and never stops
 * the others or fails the publisher, because a side effect (a notification) must not break the action
 * that caused it. A Redis-backed bus could replace this class without touching any service.
 */
export class InMemoryEventBus implements EventBus {
  private readonly handlers = new Map<EventType | '*', Set<Handler>>();

  subscribe(type: EventType | '*', handler: Handler): () => void {
    const set = this.handlers.get(type) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(type, set);
    return () => set.delete(handler);
  }

  async publish(event: Omit<DomainEvent, 'occurredAt'>): Promise<void> {
    const full: DomainEvent = { ...event, occurredAt: new Date().toISOString() };
    const targets = [...(this.handlers.get(event.type) ?? []), ...(this.handlers.get('*') ?? [])];
    for (const handler of targets) {
      try {
        await handler(full);
      } catch (error) {
        console.error(`event handler failed for ${event.type}`, error);
      }
    }
  }
}
