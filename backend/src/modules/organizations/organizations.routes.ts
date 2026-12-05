import { Router } from 'express';
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from '@site/shared';
import { asyncHandler } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { OrganizationController } from './organizations.controller';

export function buildOrganizationsRouter(c: OrganizationController): Router {
  const router = Router();
  router.get(
    '/',
    requirePermission('organizations', 'VIEW'),
    validate({ query: listOrganizationsQuerySchema }),
    asyncHandler(c.list),
  );
  router.post(
    '/',
    requirePermission('organizations', 'FULL'),
    validate({ body: createOrganizationSchema }),
    asyncHandler(c.create),
  );
  router.get('/:id', requirePermission('organizations', 'VIEW'), asyncHandler(c.get));
  router.patch(
    '/:id',
    requirePermission('organizations', 'FULL'),
    validate({ body: updateOrganizationSchema }),
    asyncHandler(c.update),
  );
  return router;
}
