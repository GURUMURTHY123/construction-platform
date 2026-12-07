import { Router } from 'express';
import { clockOutSchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createWorkSessionController } from './work-sessions.controller';

type WorkSessionController = ReturnType<typeof createWorkSessionController>;

const canSeeTasks = requirePermission('tasks', 'VIEW');
const canWorkOnTasks = requirePermission('tasks', 'EDIT');
const canManageTasks = requirePermission('tasks', 'FULL');

/** Routes under /tasks/:id for logging work on a task. */
export function buildTaskClockRouter(controller: WorkSessionController): Router {
  const router = Router();
  router.post('/:id/clock-in', canWorkOnTasks, controller.clockIn);
  router.post(
    '/:id/clock-out',
    canWorkOnTasks,
    validate({ body: clockOutSchema }),
    controller.clockOut,
  );
  router.get('/:id/work-log', canSeeTasks, controller.workLog);
  return router;
}

/** Routes under /work-sessions. */
export function buildWorkSessionsRouter(controller: WorkSessionController): Router {
  const router = Router();
  router.get('/mine/open', canSeeTasks, controller.mine);
  router.post(
    '/:id/force-clock-out',
    canManageTasks,
    validate({ body: clockOutSchema }),
    controller.forceClockOut,
  );
  return router;
}
