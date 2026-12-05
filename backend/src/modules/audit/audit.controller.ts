import type { ListAuditLogsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { toAuditLogDto } from './audit.mapper';
import type { AuditService } from './audit.service';

export class AuditController {
  constructor(private readonly audit: AuditService) {}

  list = async (req: Request, res: Response) => {
    const query = req.query as unknown as ListAuditLogsQuery;
    const page = await this.audit.list(
      requireUser(req),
      query,
      toPageRequest(query, ['createdAt'], 'createdAt:desc'),
    );
    res.json({ ...page, data: page.data.map(toAuditLogDto) });
  };
}
