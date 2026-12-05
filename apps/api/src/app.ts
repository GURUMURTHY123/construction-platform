import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { Container } from './container';
import { notFound } from './core/errors';
import { authenticate } from './core/http/authenticate';
import { errorHandler } from './core/http/error-handler';
import { requestId } from './core/http/request-id';
import { buildAuthRouter } from './modules/auth/auth.routes';

/** Builds the Express app from a container. No globals: tests build as many apps as they like. */
export function createApp(container: Container) {
  const app = express();
  const auth = authenticate(container.infrastructure.accessTokens);

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use(cors({ origin: container.env.CORS_ORIGIN.split(','), credentials: false }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const api = express.Router();
  api.use('/auth', buildAuthRouter(container.controllers.auth, auth));
  app.use('/api/v1', api);

  app.use((req, _res, next) => next(notFound(`Route ${req.method} ${req.path}`)));
  app.use(errorHandler);
  return app;
}
