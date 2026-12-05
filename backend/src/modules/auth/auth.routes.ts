import { Router } from 'express';
import type { RequestHandler } from 'express';
import { loginSchema, refreshSchema } from '@site/shared';
import { asyncHandler } from '../../common/http/async-handler';
import { validate } from '../../common/http/validate';
import type { AuthController } from './auth.controller';

export function buildAuthRouter(controller: AuthController, authenticate: RequestHandler): Router {
  const router = Router();
  router.post('/login', validate({ body: loginSchema }), asyncHandler(controller.login));
  router.post('/refresh', validate({ body: refreshSchema }), asyncHandler(controller.refresh));
  router.post('/logout', validate({ body: refreshSchema }), asyncHandler(controller.logout));
  router.get('/me', authenticate, asyncHandler(controller.me));
  return router;
}
