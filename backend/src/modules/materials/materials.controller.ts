import type { ListMaterialsQuery, ListMovementsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { toMaterialDto, toMovementDto } from './materials.mapper';
import type { MaterialService } from './materials.service';

const SORTABLE_FIELDS = ['name', 'sku', 'unitCost', 'onHand', 'createdAt'];

export function createMaterialController(materials: MaterialService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListMaterialsQuery>(req);
      const page = await materials.list(
        requireUser(req),
        query,
        toPageRequest(query, SORTABLE_FIELDS, 'name:asc'),
      );
      res.json({ ...page, data: page.data.map(toMaterialDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialDto(await materials.get(requireUser(req), req.params.id)));
    },

    async create(req: Request, res: Response) {
      res.status(201).json(toMaterialDto(await materials.create(requireUser(req), req.body)));
    },

    async update(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialDto(await materials.update(requireUser(req), req.params.id, req.body)));
    },

    async receive(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialDto(await materials.receive(requireUser(req), req.params.id, req.body)));
    },

    async adjust(req: Request<{ id: string }>, res: Response) {
      res.json(toMaterialDto(await materials.adjust(requireUser(req), req.params.id, req.body)));
    },

    async movements(req: Request<{ id: string }>, res: Response) {
      const query = validatedQuery<ListMovementsQuery>(req);
      const page = await materials.listMovements(
        requireUser(req),
        req.params.id,
        query,
        toPageRequest(query, ['createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toMovementDto) });
    },
  };
}
