import { Router } from 'express';
import { createRoleSchema, listRolesQuerySchema, updateRoleSchema } from '@site/contracts';
import { asyncHandler } from '../../core/http/async-handler';
import { requirePermission } from '../../core/http/require-permission';
import { validate } from '../../core/http/validate';
import type { RoleController } from './roles.controller';

export function buildRolesRouter(c: RoleController): Router {
  const router = Router();
  router.get(
    '/',
    requirePermission('roles', 'VIEW'),
    validate({ query: listRolesQuerySchema }),
    asyncHandler(c.list),
  );
  router.post(
    '/',
    requirePermission('roles', 'FULL'),
    validate({ body: createRoleSchema }),
    asyncHandler(c.create),
  );
  router.get('/:id', requirePermission('roles', 'VIEW'), asyncHandler(c.get));
  router.patch(
    '/:id',
    requirePermission('roles', 'FULL'),
    validate({ body: updateRoleSchema }),
    asyncHandler(c.update),
  );
  router.delete('/:id', requirePermission('roles', 'FULL'), asyncHandler(c.remove));
  return router;
}
