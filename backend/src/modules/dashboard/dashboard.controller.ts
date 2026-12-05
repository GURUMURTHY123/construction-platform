import type { DashboardQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { validatedQuery } from '../../common/http/request';
import type { DashboardService } from './dashboard.service';

export function createDashboardController(dashboard: DashboardService) {
  return {
    async get(req: Request, res: Response) {
      res.json(await dashboard.get(requireUser(req), validatedQuery<DashboardQuery>(req)));
    },
  };
}
