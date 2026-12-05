import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import type { AuthService } from './auth.service';

export class AuthController {
  constructor(private readonly auth: AuthService) {}

  login = async (req: Request, res: Response) => {
    res.json(await this.auth.login(req.body.email, req.body.password));
  };

  refresh = async (req: Request, res: Response) => {
    res.json(await this.auth.refresh(req.body.refreshToken));
  };

  logout = async (req: Request, res: Response) => {
    await this.auth.logout(req.body.refreshToken);
    res.status(204).end();
  };

  me = async (req: Request, res: Response) => {
    res.json(await this.auth.me(requireUser(req).id));
  };
}
