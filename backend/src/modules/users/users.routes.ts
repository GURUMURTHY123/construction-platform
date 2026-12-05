import { Router } from 'express';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from '@site/shared';
import { asyncHandler } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { UserController } from './users.controller';

export function buildUsersRouter(c: UserController): Router {
  const router = Router();
  router.get(
    '/',
    requirePermission('users', 'VIEW'),
    validate({ query: listUsersQuerySchema }),
    asyncHandler(c.list),
  );
  router.post(
    '/',
    requirePermission('users', 'FULL'),
    validate({ body: createUserSchema }),
    asyncHandler(c.create),
  );
  router.get('/:id', requirePermission('users', 'VIEW'), asyncHandler(c.get));
  router.patch(
    '/:id',
    requirePermission('users', 'FULL'),
    validate({ body: updateUserSchema }),
    asyncHandler(c.update),
  );
  return router;
}
