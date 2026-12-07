import type { EventType } from '@site/shared';
import { useInvalidateOnEvents } from '@/features/realtime/hooks';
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

/** Refetches the dashboard about a second after the last relevant server event. */
export function useDashboardRefresh(): void {
  useInvalidateOnEvents(DASHBOARD_EVENTS, [qk.dashboard.all], { delayMs: REFETCH_DELAY_MS });
}
