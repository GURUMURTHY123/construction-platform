import { Router } from 'express';
import { listAuditLogsQuerySchema } from '@site/shared';
import { asyncHandler } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { AuditController } from './audit.controller';

export function buildAuditRouter(c: AuditController): Router {
  const router = Router();
  router.get(
    '/',
    requirePermission('audit', 'VIEW'),
    validate({ query: listAuditLogsQuerySchema }),
    asyncHandler(c.list),
  );
  return router;
}
