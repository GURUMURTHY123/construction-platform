import type { PaginationQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { toOrganizationDto } from './organizations.mapper';
import type { OrganizationService } from './organizations.service';

export function createOrganizationController(organizations: OrganizationService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<PaginationQuery & { status?: string }>(req);
      const page = await organizations.list(
        query,
        toPageRequest(query, ['name', 'createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toOrganizationDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toOrganizationDto(await organizations.get(req.params.id)));
    },

    async create(req: Request, res: Response) {
      const { organization, adminId } = await organizations.create(req.body);
      res.status(201).json({ ...toOrganizationDto(organization), adminId });
    },

    async update(req: Request<{ id: string }>, res: Response) {
      res.json(toOrganizationDto(await organizations.update(req.params.id, req.body)));
    },
  };
}
