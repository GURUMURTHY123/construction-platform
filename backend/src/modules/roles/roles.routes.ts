import { Router } from 'express';
import { createRoleSchema, listRolesQuerySchema, updateRoleSchema } from '@site/shared';
import { asyncHandler } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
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
