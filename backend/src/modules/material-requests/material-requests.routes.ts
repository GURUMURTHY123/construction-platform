import { Router } from 'express';
import {
  createMaterialRequestSchema,
  createTaskMaterialRequestSchema,
  listMaterialRequestsQuerySchema,
  materialOptionsQuerySchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createMaterialRequestController } from './material-requests.controller';

export function buildMaterialRequestsRouter(
  controller: ReturnType<typeof createMaterialRequestController>,
): Router {
  const router = Router();
  const canView = requirePermission('inventory', 'VIEW');
  const canRequest = requirePermission('inventory', 'EDIT');
  const canIssue = requirePermission('inventory', 'FULL');

  router.get('/', canView, validate({ query: listMaterialRequestsQuerySchema }), controller.list);
  router.post('/', canRequest, validate({ body: createMaterialRequestSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.post('/:id/cancel', canRequest, controller.cancel);
  router.post('/:id/issue', canIssue, controller.issue);
  return router;
}

/**
 * Routes under /tasks/:id for material needed by a task. They are guarded by task access, not
 * inventory access, so a contractor can request material for their own task (the service checks
 * the task is theirs) without being given the inventory module.
 */
export function buildTaskMaterialRequestsRouter(
  controller: ReturnType<typeof createMaterialRequestController>,
): Router {
  const router = Router();
  const canSeeTasks = requirePermission('tasks', 'VIEW');
  const canWorkOnTasks = requirePermission('tasks', 'EDIT');
  router.get('/:id/material-requests', canSeeTasks, controller.listForTask);
  router.post(
    '/:id/material-requests',
    canWorkOnTasks,
    validate({ body: createTaskMaterialRequestSchema }),
    controller.createForTask,
  );
  router.get(
    '/:id/material-options',
    canWorkOnTasks,
    validate({ query: materialOptionsQuerySchema }),
    controller.materialOptions,
  );
  return router;
}
