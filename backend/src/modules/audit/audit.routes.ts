import { Router } from 'express';
import { listAuditLogsQuerySchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createAuditController } from './audit.controller';

export function buildAuditRouter(controller: ReturnType<typeof createAuditController>): Router {
  const router = Router();
  router.get(
    '/',
    requirePermission('audit', 'VIEW'),
    validate({ query: listAuditLogsQuerySchema }),
    controller.list,
  );
  return router;
}
