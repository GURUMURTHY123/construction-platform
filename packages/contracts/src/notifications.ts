import { z } from 'zod';
import { paginationQuerySchema } from './common';

export const NOTIFICATION_TYPES = [
  'TASK_ASSIGNED',
  'COMMENT_ADDED',
  'ADDED_TO_PROJECT',
  'APPROVAL_REQUESTED',
  'APPROVAL_DECIDED',
  'DEADLINE_APPROACHING',
  'MATERIAL_REQUEST_UPDATED',
  'INVOICE_UPDATED',
  'PROJECT_UPDATED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_PRIORITIES = ['LOW', 'HIGH'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z.enum(['true', 'false']).optional(),
  priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
  type: z.enum(NOTIFICATION_TYPES).optional(),
});
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  priority: NotificationPriority;
  resource: { type: string; id: string; projectId: string | null };
  readAt: string | null;
  createdAt: string;
}
