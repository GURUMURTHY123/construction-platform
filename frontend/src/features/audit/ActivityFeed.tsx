import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import type { EventType } from '@site/shared';
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { formatDateTime, formatRelative } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { useAuditLogs } from './api';
import { resourceLabel } from './labels';
import { useSocketEvents } from '@/features/realtime/hooks';

const FEED_SIZE = 20;
/** Waits for a burst of events (a drag across columns fires several) before refetching once. */
const REFETCH_DELAY_MS = 600;

// Module-level so the array identity is stable and the subscription is not redone on every render.
const PROJECT_EVENTS: readonly EventType[] = [
  'task.updated',
  'task.moved',
  'task.created',
  'comment.created',
  'project.updated',
  'approval.updated',
  'materialRequest.updated',
  'invoice.updated',
  'milestone.updated',
];

/**
 * The latest activity on one project as a compact timeline. The project page already joins the
 * project's realtime room, so this component only listens for the events and refetches.
 */
export function ActivityFeed({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const feed = useAuditLogs({ projectId, limit: FEED_SIZE });

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  useSocketEvents(PROJECT_EVENTS, (event) => {
    if (event.projectId !== projectId) return;
    clearTimeout(timer.current);
    // The audit entry is written by a listener on the same event, so give it a moment to land.
    timer.current = setTimeout(
      () =>
        void queryClient.invalidateQueries({
          queryKey: qk.audit.list({ projectId, limit: FEED_SIZE }),
        }),
      REFETCH_DELAY_MS,
    );
  });

  if (feed.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <span role="status" className="sr-only">
          Loading activity
        </span>
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-start gap-3">
            <Skeleton className="size-7 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (feed.isError && !feed.data) {
    return (
      <ErrorState
        title="Could not load activity"
        message="Check your connection and try again."
        onRetry={() => void feed.refetch()}
      />
    );
  }

  const entries = feed.data?.data ?? [];
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<Activity className="size-6" />}
        title="No activity yet"
        description="Task moves, comments and approvals on this project will show up here."
      />
    );
  }

  return (
    <div>
      <ol aria-label="Recent activity" className="relative flex flex-col">
        {entries.map((entry, index) => (
          <li key={entry.id} className="relative flex gap-3 pb-5 last:pb-0">
            {/* The line joins each avatar to the next; the last entry ends it. */}
            {index < entries.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-8 bottom-0 left-3.5 w-px bg-border"
              />
            )}
            <Avatar name={entry.actorName} size="sm" className="relative" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink">
                <span className="font-semibold">{entry.actorName}</span>{' '}
                <span className="text-ink-muted">{entry.summary}</span>
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                <time dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)}>
                  {formatRelative(entry.createdAt)}
                </time>
                <span aria-hidden="true">&middot;</span>
                <span>{resourceLabel(entry.resourceType)}</span>
              </p>
            </div>
          </li>
        ))}
      </ol>
      {can('audit', 'VIEW') && (
        <Link
          to={`/audit?project=${projectId}`}
          className="mt-4 inline-block text-sm font-medium text-brand-strong hover:underline"
        >
          View full audit log
        </Link>
      )}
    </div>
  );
}
