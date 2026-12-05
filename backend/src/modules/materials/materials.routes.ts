import { Router } from 'express';
import {
  adjustStockSchema,
  createMaterialSchema,
  listMaterialsQuerySchema,
  listMovementsQuerySchema,
  receiveStockSchema,
  updateMaterialSchema,
} from '@site/shared';
import { asyncHandler as h } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { MaterialController } from './materials.controller';

const read = requirePermission('inventory', 'VIEW');
const manage = requirePermission('inventory', 'FULL');

export function buildMaterialsRouter(c: MaterialController): Router {
  const router = Router();
  router.get('/', read, validate({ query: listMaterialsQuerySchema }), h(c.list));
  router.post('/', manage, validate({ body: createMaterialSchema }), h(c.create));
  router.get('/:id', read, h(c.get));
  router.patch('/:id', manage, validate({ body: updateMaterialSchema }), h(c.update));
  router.post('/:id/receive', manage, validate({ body: receiveStockSchema }), h(c.receive));
  router.post('/:id/adjust', manage, validate({ body: adjustStockSchema }), h(c.adjust));
  router.get('/:id/movements', read, validate({ query: listMovementsQuerySchema }), h(c.movements));
  return router;
}
