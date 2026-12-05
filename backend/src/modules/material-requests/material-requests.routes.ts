import { Router } from 'express';
import { createMaterialRequestSchema, listMaterialRequestsQuerySchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createMaterialRequestController } from './material-requests.controller';

export function buildMaterialRequestsRouter(
  controller: ReturnType<typeof createMaterialRequestController>,
): Router {
  const router = Router();
  const canView = requirePermission('inventory', 'VIEW');
  const canRequest = requirePermission('inventory', 'EDIT');
  const canIssue = requirePermission('inventory', 'FULL');

  router.get('/', canView, validate({ query: listMaterialRequestsQuerySchema }), controller.list);
  router.post('/', canRequest, validate({ body: createMaterialRequestSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.post('/:id/cancel', canRequest, controller.cancel);
  router.post('/:id/issue', canIssue, controller.issue);
  return router;
}
