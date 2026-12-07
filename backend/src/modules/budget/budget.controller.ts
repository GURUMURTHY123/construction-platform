import type { ListExpensesQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { requireUser } from '../../common/context';
import { validatedQuery } from '../../common/http/request';
import { toPageRequest } from '../../common/pagination';
import type { BudgetService } from './budget.service';
import { toExpenseDto } from './expenses.mapper';

export const budgetQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  overBudget: z.enum(['true']).optional(),
});
type BudgetQuery = z.infer<typeof budgetQuerySchema>;

export function createBudgetController(budget: BudgetService) {
  return {
    async overview(req: Request, res: Response) {
      const query = validatedQuery<BudgetQuery>(req);
      const pageRequest = { page: query.page, limit: query.limit, sort: {} };
      res.json(
        await budget.overview(requireUser(req), { overBudget: !!query.overBudget }, pageRequest),
      );
    },

    async forProject(req: Request<{ id: string }>, res: Response) {
      res.json(await budget.forProject(requireUser(req), req.params.id));
    },

    async listExpenses(req: Request, res: Response) {
      const query = validatedQuery<ListExpensesQuery>(req);
      const page = await budget.listExpenses(
        requireUser(req),
        query,
        toPageRequest(query, ['incurredAt', 'amount'], 'incurredAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toExpenseDto) });
    },

    async createExpense(req: Request, res: Response) {
      res.status(201).json(toExpenseDto(await budget.createExpense(requireUser(req), req.body)));
    },

    async summary(req: Request, res: Response) {
      res.json(await budget.summary(requireUser(req)));
    },
  };
}
