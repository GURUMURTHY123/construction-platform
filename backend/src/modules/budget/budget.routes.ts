import { Router } from 'express';
import { createExpenseSchema, listExpensesQuerySchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import { budgetQuerySchema } from './budget.controller';
import type { createBudgetController } from './budget.controller';

type BudgetController = ReturnType<typeof createBudgetController>;

const canView = requirePermission('budget', 'VIEW');
const canEdit = requirePermission('budget', 'EDIT');

export function buildBudgetRouter(controller: BudgetController): Router {
  const router = Router();
  router.get('/projects', canView, validate({ query: budgetQuerySchema }), controller.overview);
  router.get('/projects/:id', canView, controller.forProject);
  router.get('/summary', canView, controller.summary);
  return router;
}

export function buildExpensesRouter(controller: BudgetController): Router {
  const router = Router();
  router.get('/', canView, validate({ query: listExpensesQuerySchema }), controller.listExpenses);
  router.post('/', canEdit, validate({ body: createExpenseSchema }), controller.createExpense);
  return router;
}
