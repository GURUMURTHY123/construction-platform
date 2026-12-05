import { Router } from 'express';
import { listNotificationsQuerySchema } from '@site/shared';
import { asyncHandler as h } from '../../common/http/async-handler';
import { validate } from '../../common/http/validate';
import type { NotificationController } from './notifications.controller';

/** No module permission: every signed-in user has notifications, and each sees only their own. */
export function buildNotificationsRouter(c: NotificationController): Router {
  const router = Router();
  router.get('/', validate({ query: listNotificationsQuerySchema }), h(c.list));
  router.get('/unread-count', h(c.unreadCount));
  router.post('/read-all', h(c.markAllRead));
  router.post('/:id/read', h(c.markRead));
  return router;
}
