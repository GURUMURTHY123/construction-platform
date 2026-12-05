import type { ListUsersQuery } from '@site/contracts';
import type { Request, Response } from 'express';
import { requireUser } from '../../core/context';
import { toPageRequest } from '../../core/pagination';
import { scopeOf } from '../../core/tenancy';
import { toUserDto } from './users.mapper';
import type { UserService } from './users.service';

export class UserController {
  constructor(private readonly users: UserService) {}

  list = async (req: Request, res: Response) => {
    const scope = scopeOf(requireUser(req));
    const query = req.query as unknown as ListUsersQuery;
    const page = await this.users.list(
      scope,
      query,
      toPageRequest(query, ['name', 'email', 'createdAt'], 'name:asc'),
    );
    res.json({ ...page, data: page.data.map(toUserDto) });
  };

  get = async (req: Request, res: Response) => {
    res.json(toUserDto(await this.users.get(scopeOf(requireUser(req)), req.params.id!)));
  };

  create = async (req: Request, res: Response) => {
    res.status(201).json(toUserDto(await this.users.create(scopeOf(requireUser(req)), req.body)));
  };

  update = async (req: Request, res: Response) => {
    const actor = requireUser(req);
    res.json(toUserDto(await this.users.update(scopeOf(actor), actor, req.params.id!, req.body)));
  };
}
