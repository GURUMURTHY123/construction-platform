import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { NotificationPriority, NotificationType } from '@site/contracts';

export interface NotificationDoc {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority: NotificationPriority;
  resource: { type: string; id: string; projectId: string | null };
  readAt: Date | null;
  /** Stops the same reminder being created twice (for example one deadline warning per task per day). */
  dedupeKey: string | null;
  createdAt: Date;
}

const notificationSchema = new Schema<NotificationDoc>(
  {
    organizationId: { type: String, required: true },
    userId: { type: String, required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    priority: { type: String, enum: ['LOW', 'HIGH'], default: 'LOW' },
    resource: {
      type: { type: String, required: true },
      id: { type: String, required: true },
      projectId: { type: String, default: null },
    },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ organizationId: 1, userId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ organizationId: 1, userId: 1, createdAt: -1 });
// Only rows that carry a key take part in the uniqueness check.
notificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);

export const NotificationModel: Model<NotificationDoc> =
  (mongoose.models.Notification as Model<NotificationDoc> | undefined) ??
  mongoose.model<NotificationDoc>('Notification', notificationSchema);
