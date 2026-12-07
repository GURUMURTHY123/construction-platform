import type { InvoiceSummaryQuery, ListInvoicesQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { toInvoiceDto } from './invoices.mapper';
import type { InvoiceService } from './invoices.service';

export function createInvoiceController(invoices: InvoiceService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListInvoicesQuery>(req);
      const page = await invoices.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt', 'amount', 'number'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toInvoiceDto) });
    },

    async summary(req: Request, res: Response) {
      res.json(await invoices.summary(requireUser(req), validatedQuery<InvoiceSummaryQuery>(req)));
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toInvoiceDto(await invoices.get(requireUser(req), req.params.id)));
    },

    async create(req: Request, res: Response) {
      res.status(201).json(toInvoiceDto(await invoices.create(requireUser(req), req.body)));
    },

    async update(req: Request<{ id: string }>, res: Response) {
      res.json(toInvoiceDto(await invoices.update(requireUser(req), req.params.id, req.body)));
    },

    async submit(req: Request<{ id: string }>, res: Response) {
      res.json(toInvoiceDto(await invoices.submit(requireUser(req), req.params.id)));
    },

    async withdraw(req: Request<{ id: string }>, res: Response) {
      res.json(toInvoiceDto(await invoices.withdraw(requireUser(req), req.params.id)));
    },

    async remove(req: Request<{ id: string }>, res: Response) {
      await invoices.remove(requireUser(req), req.params.id);
      res.status(204).end();
    },

    async pay(req: Request<{ id: string }>, res: Response) {
      res.json(toInvoiceDto(await invoices.markPaid(requireUser(req), req.params.id)));
    },
  };
}
