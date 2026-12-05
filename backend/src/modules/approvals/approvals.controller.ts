import type { ApprovalType, ListApprovalsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import type { ApprovalEngine } from './approval-engine';
import { toApprovalDto } from './approvals.mapper';
import type { ApprovalService } from './approvals.service';

export function createApprovalController(approvals: ApprovalService, engine: ApprovalEngine) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListApprovalsQuery>(req);
      const page = await approvals.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt', 'decidedAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toApprovalDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toApprovalDto(await approvals.get(requireUser(req), req.params.id)));
    },

    async decide(req: Request<{ id: string }>, res: Response) {
      res.json(toApprovalDto(await engine.decide(requireUser(req), req.params.id, req.body)));
    },

    async listWorkflows(req: Request, res: Response) {
      res.json(await approvals.listWorkflows(requireUser(req)));
    },

    async setWorkflow(req: Request<{ type: ApprovalType }>, res: Response) {
      res.json(await approvals.setWorkflow(requireUser(req), req.params.type, req.body.stages));
    },

    async resetWorkflow(req: Request<{ type: ApprovalType }>, res: Response) {
      res.json(await approvals.resetWorkflow(requireUser(req), req.params.type));
    },
  };
}
