import { Router } from 'express';
import { dashboardQuerySchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createDashboardController } from './dashboard.controller';

type DashboardController = ReturnType<typeof createDashboardController>;

/** Route under /dashboard. */
export function buildDashboardRouter(controller: DashboardController): Router {
  const router = Router();
  router.get(
    '/',
    requirePermission('dashboard', 'VIEW'),
    validate({ query: dashboardQuerySchema }),
    controller.get,
  );
  return router;
}
