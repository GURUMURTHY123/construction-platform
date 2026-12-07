import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import type { AuthService } from './auth.service';
import type { PasswordSetup } from './password-setup';

export function createAuthController(auth: AuthService, passwordSetup: PasswordSetup) {
  return {
    /** Public: the token in the link is the proof of identity. */
    async setupPassword(req: Request, res: Response) {
      await passwordSetup.complete(req.body.token, req.body.password);
      res.status(204).end();
    },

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
