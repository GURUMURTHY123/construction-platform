import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { EventType } from '@site/shared';
import type { DomainEvent } from '@/lib/socket';
import { useSocket } from './SocketProvider';

/**
 * Listens to several server events with one handler. `useSocketEvent` takes a single event type and
 * hooks cannot be called in a loop, so this subscribes to the whole list inside one effect.
 */
export function useSocketEvents(
  types: readonly EventType[],
  handler: (event: DomainEvent) => void,
): void {
  const { subscribe } = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  // A string key keeps the effect from re-running when the array identity changes but types do not.
  const typesKey = types.join(',');

  useEffect(() => {
    const unsubscribers = (typesKey ? typesKey.split(',') : []).map((type) =>
      subscribe(type as EventType, (event) => handlerRef.current(event)),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [subscribe, typesKey]);
}

/**
 * Refetches the given cached queries whenever the server announces one of `types`. Invalidating
 * (instead of patching the cache by hand) keeps every filter and page correct, at the price of one
 * extra request. With `delayMs`, a burst of events (several cards moved) causes a single refetch.
 */
export function useInvalidateOnEvents(
  types: readonly EventType[],
  keys: ReadonlyArray<QueryKey>,
  { delayMs = 0 }: { delayMs?: number } = {},
): void {
  const queryClient = useQueryClient();
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  useSocketEvents(types, () => {
    const invalidate = () => {
      for (const queryKey of keysRef.current) void queryClient.invalidateQueries({ queryKey });
    };
    if (delayMs <= 0) return invalidate();
    clearTimeout(timer.current);
    timer.current = setTimeout(invalidate, delayMs);
  });
}

/**
 * Project events (tasks, requests, approvals) only reach sockets that joined the project's room, so a
 * screen that spans several projects joins all of them, and leaves when it unmounts. Joins are counted
 * by the realtime client, so leaving here never cuts off another screen using the same room.
 */
export function useJoinProjectRooms(projectIds: readonly string[]): void {
  const { joinProject, leaveProject } = useSocket();
  const key = projectIds.join(',');
  useEffect(() => {
    const ids = key ? key.split(',') : [];
    ids.forEach((id) => void joinProject(id));
    return () => ids.forEach((id) => leaveProject(id));
  }, [key, joinProject, leaveProject]);
}
