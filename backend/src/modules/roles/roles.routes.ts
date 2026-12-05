import { Router } from 'express';
import { createRoleSchema, listRolesQuerySchema, updateRoleSchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createRoleController } from './roles.controller';

export function buildRolesRouter(controller: ReturnType<typeof createRoleController>): Router {
  const router = Router();
  const canView = requirePermission('roles', 'VIEW');
  const canManage = requirePermission('roles', 'FULL');

  router.get('/', canView, validate({ query: listRolesQuerySchema }), controller.list);
  router.post('/', canManage, validate({ body: createRoleSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canManage, validate({ body: updateRoleSchema }), controller.update);
  router.delete('/:id', canManage, controller.remove);
  return router;
}
