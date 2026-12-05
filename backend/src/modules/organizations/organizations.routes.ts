import { Router } from 'express';
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createOrganizationController } from './organizations.controller';

export function buildOrganizationsRouter(
  controller: ReturnType<typeof createOrganizationController>,
): Router {
  const router = Router();
  const canView = requirePermission('organizations', 'VIEW');
  const canManage = requirePermission('organizations', 'FULL');

  router.get('/', canView, validate({ query: listOrganizationsQuerySchema }), controller.list);
  router.post('/', canManage, validate({ body: createOrganizationSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canManage, validate({ body: updateOrganizationSchema }), controller.update);
  return router;
}
