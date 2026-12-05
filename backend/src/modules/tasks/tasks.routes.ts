import { Router } from 'express';
import {
  createCommentSchema,
  createTaskSchema,
  listTasksQuerySchema,
  moveTaskSchema,
  paginationQuerySchema,
  setDependenciesSchema,
  updateTaskSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createTaskController } from './tasks.controller';

export function buildTasksRouter(controller: ReturnType<typeof createTaskController>): Router {
  const router = Router();
  const canView = requirePermission('tasks', 'VIEW');
  const canEdit = requirePermission('tasks', 'EDIT');
  const canDelete = requirePermission('tasks', 'FULL');

  router.get('/', canView, validate({ query: listTasksQuerySchema }), controller.list);
  router.post('/', canEdit, validate({ body: createTaskSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canEdit, validate({ body: updateTaskSchema }), controller.update);
  router.post('/:id/move', canEdit, validate({ body: moveTaskSchema }), controller.move);
  router.put(
    '/:id/dependencies',
    canEdit,
    validate({ body: setDependenciesSchema }),
    controller.setDependencies,
  );
  router.delete('/:id', canDelete, controller.remove);
  router.get(
    '/:id/comments',
    canView,
    validate({ query: paginationQuerySchema }),
    controller.listComments,
  );
  router.post(
    '/:id/comments',
    canEdit,
    validate({ body: createCommentSchema }),
    controller.addComment,
  );
  return router;
}
