import type { ListNotificationsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { toNotificationDto } from './notifications.mapper';
import type { NotificationService } from './notifications.service';

export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  list = async (req: Request, res: Response) => {
    const query = req.query as unknown as ListNotificationsQuery;
    const page = await this.notifications.list(
      requireUser(req),
      query,
      toPageRequest(query, ['createdAt'], 'createdAt:desc'),
    );
    res.json({ ...page, data: page.data.map(toNotificationDto) });
  };

  unreadCount = async (req: Request, res: Response) => {
    res.json({ count: await this.notifications.unreadCount(requireUser(req)) });
  };

  markRead = async (req: Request, res: Response) => {
    res.json(
      toNotificationDto(await this.notifications.markRead(requireUser(req), req.params.id!)),
    );
  };

  markAllRead = async (req: Request, res: Response) => {
    res.json({ updated: await this.notifications.markAllRead(requireUser(req)) });
  };
}
