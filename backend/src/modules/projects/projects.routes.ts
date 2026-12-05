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
import { asyncHandler as h } from '../../common/http/async-handler';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { ProjectController } from './projects.controller';

const read = requirePermission('projects', 'VIEW');
const write = requirePermission('projects', 'FULL');

/** Routes under /projects. */
export function buildProjectsRouter(c: ProjectController): Router {
  const router = Router();
  router.get('/', read, validate({ query: listProjectsQuerySchema }), h(c.list));
  router.post('/', write, validate({ body: createProjectSchema }), h(c.create));
  router.get('/:id', read, h(c.get));
  router.patch('/:id', write, validate({ body: updateProjectSchema }), h(c.update));
  router.put('/:id/team', write, validate({ body: setTeamSchema }), h(c.setTeam));
  router.get('/:id/members', read, h(c.members));
  router.get('/:id/phases', read, h(c.listPhases));
  router.post('/:id/phases', write, validate({ body: createPhaseSchema }), h(c.createPhase));
  router.get('/:id/milestones', read, h(c.listMilestones));
  router.post(
    '/:id/milestones',
    write,
    validate({ body: createMilestoneSchema }),
    h(c.createMilestone),
  );
  return router;
}

/** Routes addressed by a phase or milestone id (mounted at the API root). */
export function buildPlanItemsRouter(c: ProjectController): Router {
  const router = Router();
  router.patch('/phases/:id', write, validate({ body: updatePhaseSchema }), h(c.updatePhase));
  router.delete('/phases/:id', write, h(c.deletePhase));
  router.patch(
    '/milestones/:id',
    write,
    validate({ body: updateMilestoneSchema }),
    h(c.updateMilestone),
  );
  router.delete('/milestones/:id', write, h(c.deleteMilestone));
  return router;
}
