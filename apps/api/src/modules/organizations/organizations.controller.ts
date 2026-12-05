import type { PaginationQuery } from '@site/contracts';
import type { Request, Response } from 'express';
import { toPageRequest } from '../../core/pagination';
import { toOrganizationDto } from './organizations.mapper';
import type { OrganizationService } from './organizations.service';

export class OrganizationController {
  constructor(private readonly organizations: OrganizationService) {}

  list = async (req: Request, res: Response) => {
    const query = req.query as unknown as PaginationQuery & { status?: string };
    const page = await this.organizations.list(
      query,
      toPageRequest(query, ['name', 'createdAt'], 'createdAt:desc'),
    );
    res.json({ ...page, data: page.data.map(toOrganizationDto) });
  };

  get = async (req: Request, res: Response) => {
    res.json(toOrganizationDto(await this.organizations.get(req.params.id!)));
  };

  create = async (req: Request, res: Response) => {
    const { organization, adminId } = await this.organizations.create(req.body);
    res.status(201).json({ ...toOrganizationDto(organization), adminId });
  };

  update = async (req: Request, res: Response) => {
    res.json(toOrganizationDto(await this.organizations.update(req.params.id!, req.body)));
  };
}
