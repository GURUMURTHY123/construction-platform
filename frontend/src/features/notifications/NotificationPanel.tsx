import { forwardRef, useState } from 'react';
import { BellOff, CheckCheck } from 'lucide-react';
import type { NotificationDto } from '@site/shared';
import { Badge, Button, Checkbox, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useMarkAllRead, useNotificationList, useUnreadCount } from './hooks';
import { NotificationIcon } from './NotificationIcon';

interface NotificationPanelProps {
  /** False for accounts that have no notifications (the Super Admin has no organization). */
  available: boolean;
  onOpenItem: (notification: NotificationDto) => void;
}

function NotificationItem({
  notification,
  onOpen,
}: {
  notification: NotificationDto;
  onOpen: () => void;
}) {
  const unread = notification.readAt === null;
  const urgent = notification.priority === 'HIGH';
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex w-full items-start gap-3 border-l-2 px-4 py-3 text-left transition-colors hover:bg-surface-sunken',
          urgent ? 'border-danger' : 'border-transparent',
          unread && 'bg-brand-soft/30',
        )}
      >
        <NotificationIcon type={notification.type} priority={notification.priority} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span
              className={cn('truncate text-sm text-ink', unread ? 'font-semibold' : 'font-medium')}
            >
              {notification.title}
            </span>
            {urgent && <Badge tone="danger">Urgent</Badge>}
          </span>
          {/* One line only: the full text is on the page the notification opens. */}
          <span className="block truncate text-sm text-ink-muted">{notification.body}</span>
          <time
            dateTime={notification.createdAt}
            title={formatDateTime(notification.createdAt)}
            className="mt-0.5 block text-xs text-ink-muted"
          >
            {formatRelative(notification.createdAt)}
          </time>
        </span>
        {unread && (
          <>
            <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-brand" />
            <span className="sr-only">Unread</span>
          </>
        )}
      </button>
    </li>
  );
}

/** The dropdown behind the bell. Position and open/close are handled by NotificationCenter. */
export const NotificationPanel = forwardRef<HTMLDivElement, NotificationPanelProps>(
  function NotificationPanel({ available, onOpenItem }, ref) {
    const [unreadOnly, setUnreadOnly] = useState(false);
    const list = useNotificationList(unreadOnly, available);
    const unread = useUnreadCount();
    const markAll = useMarkAllRead();

    const items = list.data?.data ?? [];

    return (
      <div
        ref={ref}
        role="dialog"
        aria-label="Notifications"
        tabIndex={-1}
        className="fixed inset-x-2 top-16 z-40 flex max-h-[min(36rem,calc(100dvh-5rem))] animate-pop-in flex-col overflow-hidden rounded-card border bg-surface-raised shadow-raised outline-none sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
      >
        <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
          <h2 className="text-sm font-semibold text-ink">Notifications</h2>
          {available && (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<CheckCheck className="size-4" />}
              loading={markAll.isPending}
              disabled={!unread.data}
              onClick={() => markAll.mutate()}
            >
              Mark all read
            </Button>
          )}
        </div>

        {available && (
          <div className="border-b px-4">
            <Checkbox
              label="Unread only"
              checked={unreadOnly}
              onChange={(event) => setUnreadOnly(event.target.checked)}
            />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!available ? (
            <EmptyState
              icon={<BellOff className="size-6" />}
              title="No notifications here"
              description="Platform accounts are not part of an organization, so there is nothing to notify."
            />
          ) : list.isPending ? (
            <div className="flex flex-col gap-4 p-4" aria-busy="true">
              <span role="status" className="sr-only">
                Loading notifications
              </span>
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="flex items-start gap-3">
                  <Skeleton className="size-9 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : list.isError && !list.data ? (
            <ErrorState
              title="Could not load notifications"
              message="Check your connection and try again."
              onRetry={() => void list.refetch()}
              className="py-8"
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<BellOff className="size-6" />}
              title={unreadOnly ? 'No unread notifications' : 'You are all caught up'}
              description={
                unreadOnly
                  ? 'Turn off "Unread only" to see earlier ones.'
                  : 'Assignments, comments and approvals will appear here.'
              }
              className="py-8"
            />
          ) : (
            <ul className="divide-y divide-border">
              {items.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onOpen={() => onOpenItem(notification)}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  },
);
