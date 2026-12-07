import { Router } from 'express';
import type { RequestHandler } from 'express';
import { loginSchema, refreshSchema, setupPasswordSchema } from '@site/shared';
import { validate } from '../../common/http/validate';
import type { createAuthController } from './auth.controller';

export function buildAuthRouter(
  controller: ReturnType<typeof createAuthController>,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.post('/login', validate({ body: loginSchema }), controller.login);
  router.post('/refresh', validate({ body: refreshSchema }), controller.refresh);
  router.post('/logout', validate({ body: refreshSchema }), controller.logout);
  router.get('/me', authenticate, controller.me);
  router.post('/setup-password', validate({ body: setupPasswordSchema }), controller.setupPassword);
  return router;
}
