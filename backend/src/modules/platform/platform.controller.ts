import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import type { PlatformService } from './platform.service';

export function createPlatformController(platform: PlatformService) {
  return {
    async overview(req: Request, res: Response) {
      res.json(await platform.overview(requireUser(req)));
    },
  };
}
