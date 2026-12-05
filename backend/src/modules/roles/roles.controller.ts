import type { PaginationQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { scopeOf } from '../../common/tenancy';
import { toRoleDto } from './roles.mapper';
import type { RoleService } from './roles.service';

export function createRoleController(roles: RoleService) {
  return {
    async list(req: Request, res: Response) {
      const scope = scopeOf(requireUser(req));
      const query = validatedQuery<PaginationQuery>(req);
      const page = await roles.list(scope, toPageRequest(query, ['name', 'createdAt'], 'name:asc'));
      res.json({ ...page, data: page.data.map(toRoleDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      const scope = scopeOf(requireUser(req));
      res.json(toRoleDto(await roles.get(scope, req.params.id)));
    },

    async create(req: Request, res: Response) {
      const scope = scopeOf(requireUser(req));
      res.status(201).json(toRoleDto(await roles.create(scope, req.body)));
    },

    async update(req: Request<{ id: string }>, res: Response) {
      const scope = scopeOf(requireUser(req));
      res.json(toRoleDto(await roles.update(scope, req.params.id, req.body)));
    },

    async remove(req: Request<{ id: string }>, res: Response) {
      const scope = scopeOf(requireUser(req));
      await roles.remove(scope, req.params.id);
      res.status(204).end();
    },
  };
}
