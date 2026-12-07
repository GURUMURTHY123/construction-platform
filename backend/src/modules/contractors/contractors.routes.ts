import { Router } from 'express';
import {
  giveContractorLoginSchema,
  createAssignmentSchema,
  createContractorSchema,
  listAssignmentsQuerySchema,
  listContractorsQuerySchema,
  paginationQuerySchema,
  submitProgressSchema,
  updateAssignmentSchema,
  updateContractorSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createContractorController } from './contractors.controller';

type ContractorController = ReturnType<typeof createContractorController>;

const canView = requirePermission('contractors', 'VIEW');
const canManage = requirePermission('contractors', 'EDIT');

/** Routes under /contractors. */
export function buildContractorsRouter(controller: ContractorController): Router {
  const router = Router();
  router.get('/', canView, validate({ query: listContractorsQuerySchema }), controller.list);
  router.post('/', canManage, validate({ body: createContractorSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canManage, validate({ body: updateContractorSchema }), controller.update);
  router.post(
    '/:id/login',
    canManage,
    validate({ body: giveContractorLoginSchema }),
    controller.giveLogin,
  );
  router.get(
    '/:id/assignments',
    canView,
    validate({ query: listAssignmentsQuerySchema }),
    controller.listForContractor,
  );
  router.post(
    '/:id/assignments',
    canManage,
    validate({ body: createAssignmentSchema }),
    controller.createAssignment,
  );
  return router;
}

/** Routes under /assignments. */
export function buildAssignmentsRouter(controller: ContractorController): Router {
  const router = Router();
  router.get(
    '/',
    canView,
    validate({ query: listAssignmentsQuerySchema }),
    controller.listAssignments,
  );
  router.get('/:id', canView, controller.getAssignment);
  router.patch(
    '/:id',
    canManage,
    validate({ body: updateAssignmentSchema }),
    controller.updateAssignment,
  );
  router.get(
    '/:id/progress',
    canView,
    validate({ query: paginationQuerySchema }),
    controller.listProgress,
  );
  router.post(
    '/:id/progress',
    canView,
    validate({ body: submitProgressSchema }),
    controller.submitProgress,
  );
  return router;
}
