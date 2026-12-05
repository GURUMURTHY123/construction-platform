import { Router } from 'express';
import {
  adjustStockSchema,
  createMaterialSchema,
  listMaterialsQuerySchema,
  listMovementsQuerySchema,
  receiveStockSchema,
  updateMaterialSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createMaterialController } from './materials.controller';

export function buildMaterialsRouter(
  controller: ReturnType<typeof createMaterialController>,
): Router {
  const router = Router();
  const canView = requirePermission('inventory', 'VIEW');
  const canManage = requirePermission('inventory', 'FULL');

  router.get('/', canView, validate({ query: listMaterialsQuerySchema }), controller.list);
  router.post('/', canManage, validate({ body: createMaterialSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canManage, validate({ body: updateMaterialSchema }), controller.update);
  router.post(
    '/:id/receive',
    canManage,
    validate({ body: receiveStockSchema }),
    controller.receive,
  );
  router.post('/:id/adjust', canManage, validate({ body: adjustStockSchema }), controller.adjust);
  router.get(
    '/:id/movements',
    canView,
    validate({ query: listMovementsQuerySchema }),
    controller.movements,
  );
  return router;
}
