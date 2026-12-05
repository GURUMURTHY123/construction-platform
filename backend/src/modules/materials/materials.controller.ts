import type { ListMaterialsQuery, ListMovementsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { toMaterialDto, toMovementDto } from './materials.mapper';
import type { MaterialService } from './materials.service';

const SORTABLE = ['name', 'sku', 'unitCost', 'onHand', 'createdAt'];

export class MaterialController {
  constructor(private readonly materials: MaterialService) {}

  list = async (req: Request, res: Response) => {
    const query = req.query as unknown as ListMaterialsQuery;
    const page = await this.materials.list(
      requireUser(req),
      query,
      toPageRequest(query, SORTABLE, 'name:asc'),
    );
    res.json({ ...page, data: page.data.map(toMaterialDto) });
  };

  get = async (req: Request, res: Response) => {
    res.json(toMaterialDto(await this.materials.get(requireUser(req), req.params.id!)));
  };

  create = async (req: Request, res: Response) => {
    res.status(201).json(toMaterialDto(await this.materials.create(requireUser(req), req.body)));
  };

  update = async (req: Request, res: Response) => {
    res.json(
      toMaterialDto(await this.materials.update(requireUser(req), req.params.id!, req.body)),
    );
  };

  receive = async (req: Request, res: Response) => {
    res.json(
      toMaterialDto(await this.materials.receive(requireUser(req), req.params.id!, req.body)),
    );
  };

  adjust = async (req: Request, res: Response) => {
    res.json(
      toMaterialDto(await this.materials.adjust(requireUser(req), req.params.id!, req.body)),
    );
  };

  movements = async (req: Request, res: Response) => {
    const query = req.query as unknown as ListMovementsQuery;
    const page = await this.materials.listMovements(
      requireUser(req),
      req.params.id!,
      query,
      toPageRequest(query, ['createdAt'], 'createdAt:desc'),
    );
    res.json({ ...page, data: page.data.map(toMovementDto) });
  };
}
