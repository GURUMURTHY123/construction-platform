import { Router } from 'express';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createUserController } from './users.controller';

export function buildUsersRouter(controller: ReturnType<typeof createUserController>): Router {
  const router = Router();
  const canView = requirePermission('users', 'VIEW');
  const canManage = requirePermission('users', 'FULL');

  router.get('/', canView, validate({ query: listUsersQuerySchema }), controller.list);
  router.post('/', canManage, validate({ body: createUserSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canManage, validate({ body: updateUserSchema }), controller.update);
  router.post('/:id/setup-link', canManage, controller.newSetupLink);
  return router;
}
