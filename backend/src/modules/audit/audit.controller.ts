import type { ListAuditLogsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { toAuditLogDto } from './audit.mapper';
import type { AuditService } from './audit.service';

export function createAuditController(audit: AuditService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListAuditLogsQuery>(req);
      const page = await audit.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toAuditLogDto) });
    },
  };
}
