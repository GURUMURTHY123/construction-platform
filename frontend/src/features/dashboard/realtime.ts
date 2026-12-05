import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { EventType } from '@site/shared';
import { useSocket } from '@/features/realtime/SocketProvider';
import { qk } from '@/lib/query-keys';

/** Events that change a number or a chart on the dashboard. */
const DASHBOARD_EVENTS: readonly EventType[] = [
  'task.created',
  'task.updated',
  'task.moved',
  'task.deleted',
  'milestone.updated',
  'materialRequest.created',
  'materialRequest.updated',
  'invoice.updated',
  'contractor.assigned',
  'approval.updated',
  // A new project or a status change moves the project and active-site counts.
  'project.created',
  'project.updated',
];

/** A burst of events (moving several cards) should cause one refetch, not one per event. */
export const REFETCH_DELAY_MS = 1000;

/**
 * The server only sends task, milestone and request events to people who joined the project's
 * room, so the dashboard joins the rooms of the projects it shows and leaves them on unmount.
 */
export function useDashboardRooms(projectIds: readonly string[]): void {
  const { joinProject, leaveProject } = useSocket();
  // A string key keeps the effect from re-running when the array identity changes but ids do not.
  const key = projectIds.join(',');
  useEffect(() => {
    const ids = key ? key.split(',') : [];
    ids.forEach((id) => void joinProject(id));
    return () => ids.forEach((id) => leaveProject(id));
  }, [key, joinProject, leaveProject]);
}

/** Refetches the dashboard about a second after the last relevant server event. */
export function useDashboardRefresh(): void {
  const { subscribe } = useSocket();
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const schedule = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: qk.dashboard.all });
      }, REFETCH_DELAY_MS);
    };
    const unsubscribers = DASHBOARD_EVENTS.map((type) => subscribe(type, schedule));
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      clearTimeout(timer.current);
    };
  }, [subscribe, queryClient]);
}
