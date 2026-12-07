import type { ListUsersQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { scopeOf } from '../../common/tenancy';
import { toUserDto } from './users.mapper';
import type { UserService } from './users.service';

export function createUserController(users: UserService) {
  return {
    async list(req: Request, res: Response) {
      const scope = scopeOf(requireUser(req));
      const query = validatedQuery<ListUsersQuery>(req);
      const page = await users.list(
        scope,
        query,
        toPageRequest(query, ['name', 'email', 'createdAt'], 'name:asc'),
      );
      res.json({ ...page, data: page.data.map(toUserDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      const scope = scopeOf(requireUser(req));
      res.json(toUserDto(await users.get(scope, req.params.id)));
    },

    async create(req: Request, res: Response) {
      const { user, setupToken } = await users.create(requireUser(req), req.body);
      res.status(201).json({ ...toUserDto(user), setupToken });
    },

    async newSetupLink(req: Request<{ id: string }>, res: Response) {
      const scope = scopeOf(requireUser(req));
      res.status(201).json({ setupToken: await users.newSetupLink(scope, req.params.id) });
    },

    async update(req: Request<{ id: string }>, res: Response) {
      const actor = requireUser(req);
      res.json(toUserDto(await users.update(scopeOf(actor), actor, req.params.id, req.body)));
    },
  };
}
