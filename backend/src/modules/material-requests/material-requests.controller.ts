import type { ListMaterialRequestsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { readIdempotencyKey } from '../../common/http/idempotency-key';
import { validatedQuery } from '../../common/http/request';
import { toPageRequest } from '../../common/pagination';
import { toMaterialRequestDto } from './material-requests.mapper';
import type { MaterialRequestService } from './material-requests.service';

export function createMaterialRequestController(requests: MaterialRequestService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListMaterialRequestsQuery>(req);
      const page = await requests.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt', 'quantity'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toMaterialRequestDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialRequestDto(await requests.get(requireUser(req), req.params.id)));
    },

    /** 201 for a new request; 200 plus `Idempotent-Replayed: true` when the same key was sent before. */
    async create(req: Request, res: Response) {
      const { request, replayed } = await requests.create(
        requireUser(req),
        req.body,
        readIdempotencyKey(req),
      );
      if (replayed) res.setHeader('Idempotent-Replayed', 'true');
      res.status(replayed ? 200 : 201).json(toMaterialRequestDto(request));
    },

    /** From a task: same answers as `create` (201, or 200 + Idempotent-Replayed). */
    async createForTask(req: Request<{ id: string }>, res: Response) {
      const { request, replayed } = await requests.createForTask(
        requireUser(req),
        req.params.id,
        req.body,
        readIdempotencyKey(req),
      );
      if (replayed) res.setHeader('Idempotent-Replayed', 'true');
      res.status(replayed ? 200 : 201).json(toMaterialRequestDto(request));
    },

    async listForTask(req: Request<{ id: string }>, res: Response) {
      const list = await requests.listForTask(requireUser(req), req.params.id);
      res.json(list.map(toMaterialRequestDto));
    },

    async materialOptions(req: Request<{ id: string }>, res: Response) {
      const { q } = validatedQuery<{ q?: string }>(req);
      res.json(await requests.materialOptions(requireUser(req), req.params.id, q));
    },

    async cancel(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialRequestDto(await requests.cancel(requireUser(req), req.params.id)));
    },

    async issue(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialRequestDto(await requests.issue(requireUser(req), req.params.id)));
    },
  };
}
