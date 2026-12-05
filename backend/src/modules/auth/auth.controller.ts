import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import type { AuthService } from './auth.service';

export function createAuthController(auth: AuthService) {
  return {
    async login(req: Request, res: Response) {
      const { email, password } = req.body;
      res.json(await auth.login(email, password));
    },

    async refresh(req: Request, res: Response) {
      res.json(await auth.refresh(req.body.refreshToken));
    },

    async logout(req: Request, res: Response) {
      await auth.logout(req.body.refreshToken);
      res.status(204).end();
    },

    async me(req: Request, res: Response) {
      const user = requireUser(req);
      res.json(await auth.me(user.id));
    },
  };
}
