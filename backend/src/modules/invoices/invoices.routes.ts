import { Router } from 'express';
import {
  createInvoiceSchema,
  invoiceSummaryQuerySchema,
  listInvoicesQuerySchema,
  updateInvoiceSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createInvoiceController } from './invoices.controller';

export function buildInvoicesRouter(
  controller: ReturnType<typeof createInvoiceController>,
): Router {
  const router = Router();
  const canView = requirePermission('invoices', 'VIEW');
  const canEdit = requirePermission('invoices', 'EDIT');

  router.get('/', canView, validate({ query: listInvoicesQuerySchema }), controller.list);
  router.post('/', canEdit, validate({ body: createInvoiceSchema }), controller.create);
  // Before '/:id', so "summary" is not read as an invoice id.
  router.get(
    '/summary',
    canView,
    validate({ query: invoiceSummaryQuerySchema }),
    controller.summary,
  );
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canEdit, validate({ body: updateInvoiceSchema }), controller.update);
  router.delete('/:id', canEdit, controller.remove);
  router.post('/:id/submit', canEdit, controller.submit);
  router.post('/:id/withdraw', canEdit, controller.withdraw);
  router.post('/:id/pay', canEdit, controller.pay);
  return router;
}
