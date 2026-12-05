import type { ListTasksQuery, PaginationQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import type { CommentService } from './comments.service';
import { toCommentDto, toTaskDto } from './tasks.mapper';
import type { MutationMeta, TaskService } from './tasks.service';

const SORTABLE_FIELDS = ['position', 'title', 'dueDate', 'createdAt', 'updatedAt'];

/**
 * Browsers tag their own changes with this header so they can recognise (and ignore) the realtime
 * message that comes back for a change they made themselves.
 */
function mutationMeta(req: Request): MutationMeta {
  return { clientMutationId: req.header('x-client-mutation-id') || undefined };
}

export function createTaskController(tasks: TaskService, comments: CommentService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListTasksQuery>(req);
      const page = await tasks.list(
        requireUser(req),
        query,
        toPageRequest(query, SORTABLE_FIELDS, 'position:asc'),
      );
      res.json({ ...page, data: page.data.map(toTaskDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toTaskDto(await tasks.get(requireUser(req), req.params.id)));
    },

    async create(req: Request, res: Response) {
      const task = await tasks.create(requireUser(req), req.body, mutationMeta(req));
      res.status(201).json(toTaskDto(task));
    },

    async update(req: Request<{ id: string }>, res: Response) {
      const task = await tasks.update(requireUser(req), req.params.id, req.body, mutationMeta(req));
      res.json(toTaskDto(task));
    },

    async move(req: Request<{ id: string }>, res: Response) {
      const task = await tasks.move(requireUser(req), req.params.id, req.body, mutationMeta(req));
      res.json(toTaskDto(task));
    },

    async setDependencies(req: Request<{ id: string }>, res: Response) {
      const task = await tasks.setDependencies(
        requireUser(req),
        req.params.id,
        req.body,
        mutationMeta(req),
      );
      res.json(toTaskDto(task));
    },

    async remove(req: Request<{ id: string }>, res: Response) {
      await tasks.remove(requireUser(req), req.params.id, mutationMeta(req));
      res.status(204).end();
    },

    async listComments(req: Request<{ id: string }>, res: Response) {
      const query = validatedQuery<PaginationQuery>(req);
      const pageRequest = toPageRequest(query, ['createdAt'], 'createdAt:asc');
      const page = await comments.list(requireUser(req), req.params.id, pageRequest);
      res.json({ ...page, data: page.data.map(toCommentDto) });
    },

    async addComment(req: Request<{ id: string }>, res: Response) {
      const comment = await comments.add(
        requireUser(req),
        req.params.id,
        req.body.body,
        mutationMeta(req),
      );
      res.status(201).json(toCommentDto(comment));
    },
  };
}
