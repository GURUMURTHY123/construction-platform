import { Router } from 'express';
import { listNotificationsQuerySchema } from '@site/shared';
import { validate } from '../../common/http/validate';
import type { createNotificationController } from './notifications.controller';

/** No module permission: every signed-in user has notifications, and each sees only their own. */
export function buildNotificationsRouter(
  controller: ReturnType<typeof createNotificationController>,
): Router {
  const router = Router();
  router.get('/', validate({ query: listNotificationsQuerySchema }), controller.list);
  router.get('/unread-count', controller.unreadCount);
  router.post('/read-all', controller.markAllRead);
  router.post('/:id/read', controller.markRead);
  return router;
}
