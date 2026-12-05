import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { NotificationDto, Page } from '@site/shared';
import { useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { api } from '@/lib/api';

/** The shared qk factory has no notifications entry, so the keys live next to the hooks. */
export const notificationKeys = {
  all: ['notifications'] as const,
  lists: ['notifications', 'list'] as const,
  list: (filters: { unreadOnly: boolean }) => ['notifications', 'list', filters] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
};

interface UnreadCount {
  count: number;
}

const PANEL_SIZE = 20;

/**
 * Notifications belong to a person inside an organization. The Super Admin has no organization
 * and the API answers 403 for them, so every hook below stays off for that account.
 */
export function useNotificationsEnabled(): boolean {
  const { user } = useAuth();
  return Boolean(user?.organizationId);
}

export function useUnreadCount() {
  const enabled = useNotificationsEnabled();
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: ({ signal }) => api.get<UnreadCount>('/notifications/unread-count', { signal }),
    enabled,
    select: (data) => data.count,
  });
}

export function useNotificationList(unreadOnly: boolean, enabled: boolean) {
  const allowed = useNotificationsEnabled();
  return useQuery({
    queryKey: notificationKeys.list({ unreadOnly }),
    queryFn: ({ signal }) =>
      api.get<Page<NotificationDto>>('/notifications', {
        query: { limit: PANEL_SIZE, unreadOnly: unreadOnly ? 'true' : undefined },
        signal,
      }),
    enabled: allowed && enabled,
    // Switching the toggle keeps the old rows on screen until the new ones arrive.
    placeholderData: keepPreviousData,
  });
}

/** Applies `change` to every cached notification list (all/unread-only variants). */
function patchLists(
  queryClient: QueryClient,
  change: (items: NotificationDto[]) => NotificationDto[],
) {
  queryClient.setQueriesData<Page<NotificationDto>>({ queryKey: notificationKeys.lists }, (page) =>
    page ? { ...page, data: change(page.data) } : page,
  );
}

/**
 * Marks one notification read. The badge and the row update immediately (optimistic) and the
 * server's answer replaces them afterwards, so a failure simply snaps back.
 */
export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notification: NotificationDto) =>
      api.post<NotificationDto>(`/notifications/${notification.id}/read`),
    onMutate: async (notification) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      if (notification.readAt) return;
      const readAt = new Date().toISOString();
      queryClient.setQueryData<UnreadCount>(notificationKeys.unreadCount, (current) =>
        current ? { count: Math.max(0, current.count - 1) } : current,
      );
      patchLists(queryClient, (items) =>
        items.map((item) => (item.id === notification.id ? { ...item, readAt } : item)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: () => api.post<{ updated: number }>('/notifications/read-all'),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const readAt = new Date().toISOString();
      queryClient.setQueryData<UnreadCount>(notificationKeys.unreadCount, { count: 0 });
      patchLists(queryClient, (items) => items.map((item) => ({ ...item, readAt })));
    },
    onError: () => toast.error('Could not mark notifications as read', 'Please try again.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

interface NotificationCreatedPayload {
  userId?: string;
  notification?: NotificationDto;
}

/**
 * Keeps the badge and list live. The server only sends `notification.created` to the recipient's
 * own room, but the user id is checked anyway. A dropped event is harmless: reconnecting
 * invalidates every query, so the count corrects itself.
 */
export function useNotificationRealtime() {
  const enabled = useNotificationsEnabled();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  useSocketEvent<NotificationCreatedPayload>('notification.created', (event) => {
    if (!enabled) return;
    const { userId, notification } = event.payload ?? {};
    if (userId && userId !== user?.id) return;

    if (queryClient.getQueryData(notificationKeys.unreadCount)) {
      queryClient.setQueryData<UnreadCount>(notificationKeys.unreadCount, (current) =>
        current ? { count: current.count + 1 } : current,
      );
    } else {
      // The count has not loaded yet, so there is nothing to add to; fetch it instead.
      void queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
    }
    void queryClient.invalidateQueries({ queryKey: notificationKeys.lists });

    // Only urgent items interrupt; everything else waits quietly in the bell.
    if (notification?.priority === 'HIGH') toast.info(notification.title);
  });
}
