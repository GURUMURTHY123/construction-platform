import type { ListTasksQuery, PaginationQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import type { CommentService } from './comments.service';
import { toCommentDto, toTaskDto } from './tasks.mapper';
import type { MutationMeta, TaskService } from './tasks.service';

const SORTABLE = ['position', 'title', 'dueDate', 'createdAt', 'updatedAt'];

/** Clients tag their own mutations so they can recognise (and skip) the realtime echo. */
const metaOf = (req: Request): MutationMeta => ({
  clientMutationId: req.header('x-client-mutation-id') || undefined,
});

export class TaskController {
  constructor(
    private readonly tasks: TaskService,
    private readonly comments: CommentService,
  ) {}

  list = async (req: Request, res: Response) => {
    const query = req.query as unknown as ListTasksQuery;
    const page = await this.tasks.list(
      requireUser(req),
      query,
      toPageRequest(query, SORTABLE, 'position:asc'),
    );
    res.json({ ...page, data: page.data.map(toTaskDto) });
  };

  get = async (req: Request, res: Response) => {
    res.json(toTaskDto(await this.tasks.get(requireUser(req), req.params.id!)));
  };

  create = async (req: Request, res: Response) => {
    res
      .status(201)
      .json(toTaskDto(await this.tasks.create(requireUser(req), req.body, metaOf(req))));
  };

  update = async (req: Request, res: Response) => {
    res.json(
      toTaskDto(await this.tasks.update(requireUser(req), req.params.id!, req.body, metaOf(req))),
    );
  };

  move = async (req: Request, res: Response) => {
    res.json(
      toTaskDto(await this.tasks.move(requireUser(req), req.params.id!, req.body, metaOf(req))),
    );
  };

  setDependencies = async (req: Request, res: Response) => {
    res.json(
      toTaskDto(
        await this.tasks.setDependencies(requireUser(req), req.params.id!, req.body, metaOf(req)),
      ),
    );
  };

  remove = async (req: Request, res: Response) => {
    await this.tasks.remove(requireUser(req), req.params.id!, metaOf(req));
    res.status(204).end();
  };

  listComments = async (req: Request, res: Response) => {
    const query = req.query as unknown as PaginationQuery;
    const page = await this.comments.list(
      requireUser(req),
      req.params.id!,
      toPageRequest(query, ['createdAt'], 'createdAt:asc'),
    );
    res.json({ ...page, data: page.data.map(toCommentDto) });
  };

  addComment = async (req: Request, res: Response) => {
    const comment = await this.comments.add(
      requireUser(req),
      req.params.id!,
      req.body.body,
      metaOf(req),
    );
    res.status(201).json(toCommentDto(comment));
  };
}
