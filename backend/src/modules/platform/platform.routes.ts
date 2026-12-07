import { Router } from 'express';
import { requirePermission } from '../../common/http/require-permission';
import type { createPlatformController } from './platform.controller';

/** Routes under /platform (the Super Admin's platform-wide views). */
export function buildPlatformRouter(
  controller: ReturnType<typeof createPlatformController>,
): Router {
  const router = Router();
  router.get('/overview', requirePermission('organizations', 'VIEW'), controller.overview);
  return router;
}
