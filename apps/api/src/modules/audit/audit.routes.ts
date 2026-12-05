import { Router } from 'express';
import { listAuditLogsQuerySchema } from '@site/contracts';
import { asyncHandler } from '../../core/http/async-handler';
import { requirePermission } from '../../core/http/require-permission';
import { validate } from '../../core/http/validate';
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
