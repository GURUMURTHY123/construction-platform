import { useEffect, useRef } from 'react';
import type { EventType } from '@site/shared';
import { useSocket } from '@/features/realtime/SocketProvider';
import type { DomainEvent } from '@/lib/socket';

/**
 * Listens to several server events with one handler. `useSocketEvent` takes a single event type
 * and hooks cannot be called in a loop, so this subscribes to the list inside one effect.
 */
export function useSocketEvents(
  types: readonly EventType[],
  handler: (event: DomainEvent) => void,
) {
  const { subscribe } = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const unsubscribers = types.map((type) =>
      subscribe(type, (event) => handlerRef.current(event)),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [subscribe, types]);
}
