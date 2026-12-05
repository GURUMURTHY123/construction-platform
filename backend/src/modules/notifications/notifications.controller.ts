import type { ListNotificationsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { toNotificationDto } from './notifications.mapper';
import type { NotificationService } from './notifications.service';

export function createNotificationController(notifications: NotificationService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListNotificationsQuery>(req);
      const page = await notifications.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toNotificationDto) });
    },

    async unreadCount(req: Request, res: Response) {
      res.json({ count: await notifications.unreadCount(requireUser(req)) });
    },

    async markRead(req: Request<{ id: string }>, res: Response) {
      res.json(toNotificationDto(await notifications.markRead(requireUser(req), req.params.id)));
    },

    async markAllRead(req: Request, res: Response) {
      res.json({ updated: await notifications.markAllRead(requireUser(req)) });
    },
  };
}
