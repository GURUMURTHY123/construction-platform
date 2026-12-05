import type { PaginationQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { toPageRequest } from '../../common/pagination';
import { requireUser } from '../../common/context';
import { scopeOf } from '../../common/tenancy';
import { toRoleDto } from './roles.mapper';
import type { RoleService } from './roles.service';

export class RoleController {
  constructor(private readonly roles: RoleService) {}

  private scope = (req: Request) => scopeOf(requireUser(req));

  list = async (req: Request, res: Response) => {
    const page = await this.roles.list(
      this.scope(req),
      toPageRequest(req.query as unknown as PaginationQuery, ['name', 'createdAt'], 'name:asc'),
    );
    res.json({ ...page, data: page.data.map(toRoleDto) });
  };

  get = async (req: Request, res: Response) => {
    res.json(toRoleDto(await this.roles.get(this.scope(req), req.params.id!)));
  };

  create = async (req: Request, res: Response) => {
    res.status(201).json(toRoleDto(await this.roles.create(this.scope(req), req.body)));
  };

  update = async (req: Request, res: Response) => {
    res.json(toRoleDto(await this.roles.update(this.scope(req), req.params.id!, req.body)));
  };

  remove = async (req: Request, res: Response) => {
    await this.roles.remove(this.scope(req), req.params.id!);
    res.status(204).end();
  };
}
