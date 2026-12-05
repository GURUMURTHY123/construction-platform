import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { EventType } from '@site/shared';
import { useSocket } from '@/features/realtime/SocketProvider';

/**
 * Refetches the given cached queries whenever the server announces one of `types`. Invalidating
 * (instead of patching the cache by hand) keeps the screen correct for filters and pages we are
 * not looking at, at the price of one extra request.
 */
export function useInvalidateOnEvents(
  types: readonly EventType[],
  keys: ReadonlyArray<QueryKey>,
): void {
  const { subscribe } = useSocket();
  const queryClient = useQueryClient();
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const typesKey = types.join(',');

  useEffect(() => {
    const unsubscribers = typesKey.split(',').map((type) =>
      subscribe(type as EventType, () => {
        for (const queryKey of keysRef.current) void queryClient.invalidateQueries({ queryKey });
      }),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [subscribe, queryClient, typesKey]);
}
