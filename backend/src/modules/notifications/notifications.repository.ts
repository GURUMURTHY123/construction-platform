import { isValidId } from '../../common/ids';
import { toPage } from '../../common/pagination';
import type { Page, PageRequest } from '../../common/pagination';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { NotificationModel } from './notifications.schema';
import type { NotificationDoc } from './notifications.schema';

export type Notification = NotificationDoc & { id: string };

export class NotificationRepository extends TenantRepository<NotificationDoc> {
  constructor() {
    super(NotificationModel);
  }

  /** A user's own notifications only: the user id is part of every query, not just the organization. */
  async pageForUser(
    scope: TenantScope,
    userId: string,
    filter: object,
    req: PageRequest,
  ): Promise<Page<Notification>> {
    return this.page(scope, { ...filter, userId }, req);
  }

  countUnread(scope: TenantScope, userId: string): Promise<number> {
    return this.count(scope, { userId, readAt: null });
  }

  /**
   * Marks one notification read. The update only matches an unread row, so the first read time is kept
   * when it is read again; a repeat call simply returns the row as it already is.
   */
  async markRead(
    scope: TenantScope,
    userId: string,
    id: string,
    at: Date,
  ): Promise<Notification | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, userId, readAt: null }),
        { $set: { readAt: at } },
        { new: true },
      )
      .lean();
    if (updated) return this.toPlain(updated);
    return this.toPlain(await this.model.findOne(this.scoped(scope, { _id: id, userId })).lean());
  }

  async markAllRead(scope: TenantScope, userId: string, at: Date): Promise<number> {
    const result = await this.model.updateMany(this.scoped(scope, { userId, readAt: null }), {
      $set: { readAt: at },
    });
    return result.modifiedCount;
  }
}

export { toPage };
