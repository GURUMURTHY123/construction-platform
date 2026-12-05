import type { NotificationDto } from '@site/contracts';
import type { Notification } from './notifications.repository';

export const toNotificationDto = (n: Notification): NotificationDto => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  priority: n.priority,
  resource: n.resource,
  readAt: n.readAt ? n.readAt.toISOString() : null,
  createdAt: n.createdAt.toISOString(),
});
