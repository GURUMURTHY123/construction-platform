import { useEffect } from 'react';
import { useSocket } from '@/features/realtime/SocketProvider';

/**
 * Project events (material requests, approvals) are only delivered to sockets that joined that
 * project's room, and these screens span every project the user can see, so join them all.
 *
 * It never leaves: the realtime client does not count joins, so leaving here could silently cut
 * off another screen that shares the same room. Rooms are cleared when the user signs out.
 */
export function useJoinProjectRooms(projectIds: readonly string[]): void {
  const { joinProject } = useSocket();
  const key = projectIds.join(',');
  useEffect(() => {
    for (const id of key ? key.split(',') : []) void joinProject(id);
  }, [key, joinProject]);
}
