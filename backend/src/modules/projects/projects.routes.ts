import { Router } from 'express';
import {
  createMilestoneSchema,
  createPhaseSchema,
  createProjectSchema,
  listProjectsQuerySchema,
  setTeamSchema,
  updateMilestoneSchema,
  updatePhaseSchema,
  updateProjectSchema,
} from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createProjectController } from './projects.controller';

type ProjectController = ReturnType<typeof createProjectController>;

const canView = requirePermission('projects', 'VIEW');
const canManage = requirePermission('projects', 'FULL');
const canRequestCompletion = requirePermission('tasks', 'EDIT');

/** Routes under /projects. */
export function buildProjectsRouter(controller: ProjectController): Router {
  const router = Router();
  router.get('/', canView, validate({ query: listProjectsQuerySchema }), controller.list);
  router.post('/', canManage, validate({ body: createProjectSchema }), controller.create);
  router.get('/:id', canView, controller.get);
  router.patch('/:id', canManage, validate({ body: updateProjectSchema }), controller.update);
  router.put('/:id/team', canManage, validate({ body: setTeamSchema }), controller.setTeam);
  router.get('/:id/members', canView, controller.members);
  router.get('/:id/phases', canView, controller.listPhases);
  router.post(
    '/:id/phases',
    canManage,
    validate({ body: createPhaseSchema }),
    controller.createPhase,
  );
  router.get('/:id/milestones', canView, controller.listMilestones);
  router.post(
    '/:id/milestones',
    canManage,
    validate({ body: createMilestoneSchema }),
    controller.createMilestone,
  );
  return router;
}

/** Routes addressed by a phase or milestone id (mounted at the API root). */
export function buildPlanItemsRouter(controller: ProjectController): Router {
  const router = Router();
  router.patch(
    '/phases/:id',
    canManage,
    validate({ body: updatePhaseSchema }),
    controller.updatePhase,
  );
  router.delete('/phases/:id', canManage, controller.deletePhase);
  router.patch(
    '/milestones/:id',
    canManage,
    validate({ body: updateMilestoneSchema }),
    controller.updateMilestone,
  );
  router.delete('/milestones/:id', canManage, controller.deleteMilestone);
  router.post(
    '/milestones/:id/request-completion',
    canRequestCompletion,
    controller.requestMilestoneCompletion,
  );
  router.post(
    '/milestones/:id/withdraw-completion',
    canRequestCompletion,
    controller.withdrawMilestoneCompletion,
  );
  return router;
}
