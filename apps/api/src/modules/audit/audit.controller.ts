import type { ListAuditLogsQuery } from '@site/contracts';
import type { Request, Response } from 'express';
import { requireUser } from '../../core/context';
import { toPageRequest } from '../../core/pagination';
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
