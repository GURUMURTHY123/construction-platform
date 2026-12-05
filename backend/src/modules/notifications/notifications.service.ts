import type { ListNotificationsQuery, NotificationPriority, NotificationType } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { notFound } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { Clock } from '../../common/ports';
import { scopeOf } from '../../common/tenancy';
import { toNotificationDto } from './notifications.mapper';
import type { Notification, NotificationRepository } from './notifications.repository';

export interface NotificationDraft {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  priority?: NotificationPriority;
  resource: { type: string; id: string; projectId?: string | null };
  dedupeKey?: string;
}

export class NotificationService {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  /**
   * Creates the notification and announces it so the recipient's browser can show it at once.
   * Returns null when the same dedupeKey already exists (a repeat of a reminder).
   */
  async notify(organizationId: string, draft: NotificationDraft): Promise<Notification | null> {
    try {
      const created = await this.notifications.insert(
        { organizationId },
        {
          userId: draft.userId,
          type: draft.type,
          title: draft.title,
          body: draft.body ?? '',
          priority: draft.priority ?? 'LOW',
          resource: { ...draft.resource, projectId: draft.resource.projectId ?? null },
          readAt: null,
          dedupeKey: draft.dedupeKey ?? null,
        },
      );
      await this.bus.publish({
        type: 'notification.created',
        organizationId,
        actorId: null,
        projectId: created.resource.projectId ?? undefined,
        payload: { userId: draft.userId, notification: toNotificationDto(created) },
      });
      return created;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return null;
      throw error;
    }
  }

  list(
    user: AuthUser,
    query: ListNotificationsQuery,
    page: PageRequest,
  ): Promise<Page<Notification>> {
    const filter: Record<string, unknown> = {};
    if (query.unreadOnly === 'true') filter.readAt = null;
    if (query.priority) filter.priority = query.priority;
    if (query.type) filter.type = query.type;
    return this.notifications.pageForUser(scopeOf(user), user.id, filter, page);
  }

  unreadCount(user: AuthUser): Promise<number> {
    return this.notifications.countUnread(scopeOf(user), user.id);
  }

  async markRead(user: AuthUser, id: string): Promise<Notification> {
    const row = await this.notifications.markRead(scopeOf(user), user.id, id, this.clock.now());
    if (!row) throw notFound('Notification');
    return row;
  }

  markAllRead(user: AuthUser): Promise<number> {
    return this.notifications.markAllRead(scopeOf(user), user.id, this.clock.now());
  }
}
