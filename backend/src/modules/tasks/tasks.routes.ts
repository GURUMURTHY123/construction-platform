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
import { asyncHandler as h } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { TaskController } from './tasks.controller';

const read = requirePermission('tasks', 'VIEW');
const write = requirePermission('tasks', 'EDIT');
const remove = requirePermission('tasks', 'FULL');

export function buildTasksRouter(c: TaskController): Router {
  const router = Router();
  router.get('/', read, validate({ query: listTasksQuerySchema }), h(c.list));
  router.post('/', write, validate({ body: createTaskSchema }), h(c.create));
  router.get('/:id', read, h(c.get));
  router.patch('/:id', write, validate({ body: updateTaskSchema }), h(c.update));
  router.post('/:id/move', write, validate({ body: moveTaskSchema }), h(c.move));
  router.put(
    '/:id/dependencies',
    write,
    validate({ body: setDependenciesSchema }),
    h(c.setDependencies),
  );
  router.delete('/:id', remove, h(c.remove));
  router.get('/:id/comments', read, validate({ query: paginationQuerySchema }), h(c.listComments));
  router.post('/:id/comments', write, validate({ body: createCommentSchema }), h(c.addComment));
  return router;
}
