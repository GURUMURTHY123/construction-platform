import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { Container } from './container';
import { notFound } from './common/errors';
import { authenticate } from './common/http/authenticate';
import { errorHandler } from './common/http/error-handler';
import { requestId } from './common/http/request-id';
import { requestLogger } from './common/http/request-logger';
import { buildAuthRouter } from './modules/auth/auth.routes';
import { buildDocumentsRouter } from './modules/documents/documents.routes';
import { buildDashboardRouter } from './modules/dashboard/dashboard.routes';
import { buildBudgetRouter, buildExpensesRouter } from './modules/budget/budget.routes';
import {
  buildAssignmentsRouter,
  buildContractorsRouter,
} from './modules/contractors/contractors.routes';
import { buildInvoicesRouter } from './modules/invoices/invoices.routes';
import { buildApprovalsRouter, buildWorkflowsRouter } from './modules/approvals/approvals.routes';
import {
  buildMaterialRequestsRouter,
  buildTaskMaterialRequestsRouter,
} from './modules/material-requests/material-requests.routes';
import { buildAuditRouter } from './modules/audit/audit.routes';
import { buildMaterialsRouter } from './modules/materials/materials.routes';
import { buildNotificationsRouter } from './modules/notifications/notifications.routes';
import { buildOrganizationsRouter } from './modules/organizations/organizations.routes';
import { buildPlanItemsRouter, buildProjectsRouter } from './modules/projects/projects.routes';
import { buildTasksRouter } from './modules/tasks/tasks.routes';
import { buildRolesRouter } from './modules/roles/roles.routes';
import { buildUsersRouter } from './modules/users/users.routes';
import { buildPlatformRouter } from './modules/platform/platform.routes';
import {
  buildTaskClockRouter,
  buildWorkSessionsRouter,
} from './modules/tasks/work-sessions.routes';

/** Builds the Express app from a container. No globals: tests build as many apps as they like. */
export function createApp(container: Container) {
  const app = express();
  const auth = authenticate(container.infrastructure.accessTokens);

  app.disable('x-powered-by');
  app.use(requestId);
  // Quiet in tests, so their output stays readable.
  app.use(requestLogger({ enabled: container.env.NODE_ENV !== 'test' }));
  app.use(helmet());
  app.use(cors({ origin: container.env.CORS_ORIGIN.split(','), credentials: false }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const api = express.Router();
  api.use('/auth', buildAuthRouter(container.controllers.auth, auth));
  // Everything below requires a signed-in caller.
  api.use('/organizations', auth, buildOrganizationsRouter(container.controllers.organizations));
  api.use('/roles', auth, buildRolesRouter(container.controllers.roles));
  api.use('/users', auth, buildUsersRouter(container.controllers.users));
  api.use('/projects', auth, buildProjectsRouter(container.controllers.projects));
  api.use('/tasks', auth, buildTasksRouter(container.controllers.tasks));
  api.use('/tasks', auth, buildTaskClockRouter(container.controllers.workSessions));
  api.use('/work-sessions', auth, buildWorkSessionsRouter(container.controllers.workSessions));
  api.use('/tasks', auth, buildTaskMaterialRequestsRouter(container.controllers.materialRequests));
  api.use('/approvals', auth, buildApprovalsRouter(container.controllers.approvals));
  api.use('/approval-workflows', auth, buildWorkflowsRouter(container.controllers.approvals));
  api.use(
    '/material-requests',
    auth,
    buildMaterialRequestsRouter(container.controllers.materialRequests),
  );
  api.use('/contractors', auth, buildContractorsRouter(container.controllers.contractors));
  api.use('/assignments', auth, buildAssignmentsRouter(container.controllers.contractors));
  api.use('/invoices', auth, buildInvoicesRouter(container.controllers.invoices));
  api.use('/documents', auth, buildDocumentsRouter(container.controllers.documents));
  api.use('/dashboard', auth, buildDashboardRouter(container.controllers.dashboard));
  api.use('/budget', auth, buildBudgetRouter(container.controllers.budget));
  api.use('/expenses', auth, buildExpensesRouter(container.controllers.budget));
  api.use('/materials', auth, buildMaterialsRouter(container.controllers.materials));
  api.use('/audit-logs', auth, buildAuditRouter(container.controllers.audit));
  api.use('/notifications', auth, buildNotificationsRouter(container.controllers.notifications));
  api.use('/', auth, buildPlanItemsRouter(container.controllers.projects));
  api.use('/platform', auth, buildPlatformRouter(container.controllers.platform));
  app.use('/api/v1', api);

  app.use((req, _res, next) => next(notFound(`Route ${req.method} ${req.path}`)));
  app.use(errorHandler);
  return app;
}
