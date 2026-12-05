import { Router } from 'express';
import { z } from 'zod';
import {
  APPROVAL_TYPES,
  decisionSchema,
  listApprovalsQuerySchema,
  setWorkflowSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createApprovalController } from './approvals.controller';

const typeParam = z.object({ type: z.enum(APPROVAL_TYPES) });

export function buildApprovalsRouter(
  controller: ReturnType<typeof createApprovalController>,
): Router {
  const router = Router();
  const canView = requirePermission('approvals', 'VIEW');
  const canDecide = requirePermission('approvals', 'EDIT');

  router.get('/', canView, validate({ query: listApprovalsQuerySchema }), controller.list);
  router.get('/:id', canView, controller.get);
  router.post('/:id/decision', canDecide, validate({ body: decisionSchema }), controller.decide);
  return router;
}

export function buildWorkflowsRouter(
  controller: ReturnType<typeof createApprovalController>,
): Router {
  const router = Router();
  const canView = requirePermission('approvals', 'VIEW');
  const canConfigure = requirePermission('approvals', 'FULL');

  router.get('/', canView, controller.listWorkflows);
  router.put(
    '/:type',
    canConfigure,
    validate({ params: typeParam, body: setWorkflowSchema }),
    controller.setWorkflow,
  );
  router.delete('/:type', canConfigure, validate({ params: typeParam }), controller.resetWorkflow);
  return router;
}
